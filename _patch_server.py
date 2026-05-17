from pathlib import Path
import re

path = Path('/home/ubuntu/savevideospk/server.js')
text = path.read_text()

# Insert axios require
if "const axios = require('axios');" not in text:
    text = text.replace(
        "const { exec } = require('child_process');\nconst fs = require('fs');",
        "const { exec } = require('child_process');\nconst axios = require('axios');\nconst fs = require('fs');"
    )

# Insert Discord config + helpers after logger definition
if 'notifyDiscordError' not in text:
    anchor = "});\n\n// Create downloads directory if it doesn't exist"
    insert_block = """
const DISCORD_WEBHOOK = process.env.DISCORD_WEBHOOK || '';
const DISCORD_ALERTS_ENABLED = Boolean(DISCORD_WEBHOOK) && process.env.DISCORD_ALERTS_ENABLED !== 'false';
const DISCORD_ALERT_COOLDOWN_MS = Number.parseInt(process.env.DISCORD_ALERT_COOLDOWN_MS || '300000', 10);
const discordAlertCache = new Map();

function truncate(value, maxLength) {
    if (value === undefined || value === null) return '';
    const str = String(value);
    if (str.length <= maxLength) return str;
    return str.slice(0, maxLength - 3) + '...';
}

function shouldSendDiscordAlert(key) {
    const now = Date.now();
    const last = discordAlertCache.get(key);
    if (last && now - last < DISCORD_ALERT_COOLDOWN_MS) {
        return false;
    }
    discordAlertCache.set(key, now);
    return true;
}

function buildExtraFields({ quality, formatId, downloadId }) {
    const fields = [];
    if (quality) {
        fields.push({ name: 'Quality', value: truncate(quality, 100), inline: true });
    }
    if (formatId) {
        fields.push({ name: 'Format ID', value: truncate(formatId, 100), inline: true });
    }
    if (downloadId) {
        fields.push({ name: 'Download ID', value: String(downloadId), inline: true });
    }
    return fields;
}

async function notifyDiscordError({ endpoint, url, platform, error, status, ip, userAgent, extraFields }) {
    if (!DISCORD_ALERTS_ENABLED) return;

    const errorText = error ? String(error) : 'Unknown error';
    const key = `${endpoint}|${platform || 'unknown'}|${truncate(errorText, 120)}`;
    if (!shouldSendDiscordAlert(key)) return;

    const fields = [
        { name: 'Endpoint', value: endpoint || 'unknown', inline: true },
        { name: 'Status', value: String(status || 'unknown'), inline: true },
        { name: 'Platform', value: platform || 'Unknown', inline: true }
    ];

    if (url) {
        fields.push({ name: 'URL', value: truncate(url, 900), inline: false });
    }
    fields.push({ name: 'Error', value: truncate(errorText, 900), inline: false });
    fields.push({ name: 'IP', value: ip || 'Unknown', inline: true });

    if (Array.isArray(extraFields) && extraFields.length > 0) {
        fields.push(...extraFields);
    }

    if (userAgent) {
        fields.push({ name: 'User-Agent', value: truncate(userAgent, 900), inline: false });
    }

    const payload = {
        content: 'User video request failed',
        embeds: [
            {
                title: 'Video Download Error',
                color: 0xff0000,
                fields,
                timestamp: new Date().toISOString()
            }
        ]
    };

    try {
        await axios.post(DISCORD_WEBHOOK, payload);
    } catch (err) {
        logger.warn('Discord alert failed:', err.message);
    }
}
"""

    if anchor in text:
        text = text.replace(anchor, '});\n\n' + insert_block + '\n\n// Create downloads directory if it does\'t exist', 1)
    else:
        raise SystemExit('Logger anchor not found for insert')

# Replace /api/video/info handler
pattern = re.compile(r"app\.post\('/api/video/info', async \(req, res\) => \{.*?\n\}\);", re.DOTALL)
match = pattern.search(text)
if not match:
    raise SystemExit('api/video/info block not found')

info_block = """app.post('/api/video/info', async (req, res) => {
    let cleanUrl = '';
    let platform = 'Unknown';
    const userAgent = req.get('user-agent');

    try {
        const { url } = req.body;

        if (!url || typeof url !== 'string' || url.trim().length === 0) {
            notifyDiscordError({
                endpoint: '/api/video/info',
                status: 400,
                error: 'Valid URL is required',
                url,
                platform,
                ip: req.ip,
                userAgent
            });
            return res.status(400).json({ error: 'Valid URL is required' });
        }

        cleanUrl = url.trim();
        platform = detectPlatform(cleanUrl);

        const validation = validateUrl(cleanUrl);
        if (!validation.valid) {
            notifyDiscordError({
                endpoint: '/api/video/info',
                status: 400,
                error: validation.error,
                url: cleanUrl,
                platform,
                ip: req.ip,
                userAgent
            });
            return res.status(400).json({ error: validation.error });
        }

        // Check yt-dlp
        const ytDlpStatus = await checkYtDlp();
        if (!ytDlpStatus.installed) {
            notifyDiscordError({
                endpoint: '/api/video/info',
                status: 500,
                error: 'yt-dlp is not installed',
                url: cleanUrl,
                platform,
                ip: req.ip,
                userAgent
            });
            return res.status(500).json({
                error: 'yt-dlp is not installed',
                install: 'pip install --upgrade yt-dlp',
                version: ytDlpStatus.version
            });
        }

        const videoInfo = await getVideoInfo(cleanUrl);
        res.json(videoInfo);

    } catch (error) {
        notifyDiscordError({
            endpoint: '/api/video/info',
            status: 500,
            error: error.message,
            url: cleanUrl,
            platform,
            ip: req.ip,
            userAgent
        });
        logger.error('Video info error:', error);
        res.status(500).json({
            error: error.message,
            suggestion: 'Check URL validity and server setup'
        });
    }
});"""

text = text[:match.start()] + info_block + text[match.end():]

# Update /api/video/download handler setup variables
text = text.replace(
    "app.post('/api/video/download', async (req, res) => {\n    let downloadId;\n    try {\n        const { url, format_id, quality } = req.body;",
    "app.post('/api/video/download', async (req, res) => {\n    let downloadId;\n    let cleanUrl = '';\n    let platform = 'Unknown';\n    let rawUrl = '';\n    let formatId;\n    let qualityValue;\n    const userAgent = req.get('user-agent');\n    try {\n        const { url, format_id, quality } = req.body;\n        rawUrl = url;\n        formatId = format_id;\n        qualityValue = quality;"
)

# Add Discord notification on download validation errors
text = text.replace(
    "return res.status(400).json({ error: 'Valid URL is required' });",
    "notifyDiscordError({\n            endpoint: '/api/video/download',\n            status: 400,\n            error: 'Valid URL is required',\n            url: rawUrl,\n            platform,\n            ip: req.ip,\n            userAgent,\n            extraFields: buildExtraFields({ quality: qualityValue, formatId })\n        });\n        return res.status(400).json({ error: 'Valid URL is required' });",
    1
)

text = text.replace(
    "return res.status(400).json({ error: validation.error });",
    "notifyDiscordError({\n            endpoint: '/api/video/download',\n            status: 400,\n            error: validation.error,\n            url: cleanUrl,\n            platform,\n            ip: req.ip,\n            userAgent,\n            extraFields: buildExtraFields({ quality: qualityValue, formatId })\n        });\n        return res.status(400).json({ error: validation.error });",
    1
)

text = text.replace(
    "return res.status(400).json({ error: 'Invalid format ID' });",
    "notifyDiscordError({\n            endpoint: '/api/video/download',\n            status: 400,\n            error: 'Invalid format ID',\n            url: cleanUrl,\n            platform,\n            ip: req.ip,\n            userAgent,\n            extraFields: buildExtraFields({ quality: qualityValue, formatId })\n        });\n        return res.status(400).json({ error: 'Invalid format ID' });"
)

text = text.replace(
    "return res.status(400).json({ error: 'Invalid quality parameter' });",
    "notifyDiscordError({\n            endpoint: '/api/video/download',\n            status: 400,\n            error: 'Invalid quality parameter',\n            url: cleanUrl,\n            platform,\n            ip: req.ip,\n            userAgent,\n            extraFields: buildExtraFields({ quality: qualityValue, formatId })\n        });\n        return res.status(400).json({ error: 'Invalid quality parameter' });"
)

text = text.replace(
    "return res.status(500).json({ error: 'yt-dlp not available' });",
    "notifyDiscordError({\n            endpoint: '/api/video/download',\n            status: 500,\n            error: 'yt-dlp not available',\n            url: cleanUrl,\n            platform,\n            ip: req.ip,\n            userAgent,\n            extraFields: buildExtraFields({ quality: qualityValue, formatId })\n        });\n        return res.status(500).json({ error: 'yt-dlp not available' });"
)

# Ensure platform is set for download
text = text.replace(
    "const cleanUrl = url.trim();\n        const validation = validateUrl(cleanUrl);",
    "const cleanUrl = url.trim();\n        platform = detectPlatform(cleanUrl);\n        const validation = validateUrl(cleanUrl);"
)

# Add Discord notification in download catch block
text = text.replace(
    "} catch (error) {\n        logger.error(`Download error for IP ${req.ip}:`, error);",
    "} catch (error) {\n        notifyDiscordError({\n            endpoint: '/api/video/download',\n            status: 500,\n            error: error.message,\n            url: cleanUrl || rawUrl,\n            platform,\n            ip: req.ip,\n            userAgent,\n            extraFields: buildExtraFields({ quality: qualityValue, formatId, downloadId })\n        });\n        logger.error(`Download error for IP ${req.ip}:`, error);"
)

path.write_text(text)
