from pathlib import Path
import re

path = Path('/home/ubuntu/savevideospk/server.js')
text = path.read_text()

# Restore /api/video/info handler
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

# Fix malformed yt-dlp comment in download route if present
text = text.replace("// Check yt-dlp        const ytDlpStatus = await checkYtDlp();",
                    "// Check yt-dlp\n        const ytDlpStatus = await checkYtDlp();")

path.write_text(text)
