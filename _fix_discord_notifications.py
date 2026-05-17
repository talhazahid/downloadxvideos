from pathlib import Path
import re

path = Path('/home/ubuntu/savevideospk/server.js')
text = path.read_text()

# Fix typo in comment
text = text.replace("does't", "doesn't")

# Replace /api/video/info handler with correct version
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

# Replace initial part of /api/video/download handler up to validation section
pattern = re.compile(r"app\.post\('/api/video/download', async \(req, res\) => \{.*?\n\s*// Validate format_id", re.DOTALL)
match = pattern.search(text)
if not match:
    raise SystemExit('api/video/download header block not found')

new_download_head = """app.post('/api/video/download', async (req, res) => {
    let downloadId;
    let cleanUrl = '';
    let platform = 'Unknown';
    let rawUrl = '';
    let formatId;
    let qualityValue;
    const userAgent = req.get('user-agent');
    try {
        const { url, format_id, quality } = req.body;
        rawUrl = url;
        formatId = format_id;
        qualityValue = quality;

        if (!url || typeof url !== 'string' || url.trim().length === 0) {
            notifyDiscordError({
                endpoint: '/api/video/download',
                status: 400,
                error: 'Valid URL is required',
                url: rawUrl,
                platform,
                ip: req.ip,
                userAgent,
                extraFields: buildExtraFields({ quality: qualityValue, formatId })
            });
            return res.status(400).json({ error: 'Valid URL is required' });
        }

        cleanUrl = url.trim();
        platform = detectPlatform(cleanUrl);
        const validation = validateUrl(cleanUrl);
        if (!validation.valid) {
            notifyDiscordError({
                endpoint: '/api/video/download',
                status: 400,
                error: validation.error,
                url: cleanUrl,
                platform,
                ip: req.ip,
                userAgent,
                extraFields: buildExtraFields({ quality: qualityValue, formatId })
            });
            return res.status(400).json({ error: validation.error });
        }

        // Validate format_id"""

text = text[:match.start()] + new_download_head + text[match.end():]

path.write_text(text)
