from pathlib import Path
import re

path = Path('/home/ubuntu/savevideospk/server.js')
text = path.read_text()

format_block = """// Validate format_id
        if (format_id && (typeof format_id !== 'string' || format_id.length > 50 || !/^[a-zA-Z0-9._-]+$/.test(format_id))) {
            notifyDiscordError({
                endpoint: '/api/video/download',
                status: 400,
                error: 'Invalid format ID',
                url: cleanUrl,
                platform,
                ip: req.ip,
                userAgent,
                extraFields: buildExtraFields({ quality: qualityValue, formatId })
            });
            return res.status(400).json({ error: 'Invalid format ID' });
        }
"""

quality_block = """// Validate quality
        if (quality && !['Audio Only', 'Best Available'].includes(quality) && !/^\d+p$/.test(quality) && !/^(HD|Medium|Low)\s*\(/.test(quality)) {
            notifyDiscordError({
                endpoint: '/api/video/download',
                status: 400,
                error: 'Invalid quality parameter',
                url: cleanUrl,
                platform,
                ip: req.ip,
                userAgent,
                extraFields: buildExtraFields({ quality: qualityValue, formatId })
            });
            return res.status(400).json({ error: 'Invalid quality parameter' });
        }
"""

ytdlp_block = """        const ytDlpStatus = await checkYtDlp();
        if (!ytDlpStatus.installed) {
            notifyDiscordError({
                endpoint: '/api/video/download',
                status: 500,
                error: 'yt-dlp not available',
                url: cleanUrl,
                platform,
                ip: req.ip,
                userAgent,
                extraFields: buildExtraFields({ quality: qualityValue, formatId })
            });
            return res.status(500).json({ error: 'yt-dlp not available' });
        }
"""

# Escape backslashes in replacement strings for re.sub
format_repl = format_block.replace('\\', '\\\\')
quality_repl = quality_block.replace('\\', '\\\\')
ytdlp_repl = ytdlp_block.replace('\\', '\\\\')

# Replace format block
text = re.sub(
    r"// Validate format_id\n\s*if \(format_id[\s\S]*?return res\.status\(400\)\.json\(\{ error: 'Invalid format ID' \}\);\n\s*\}\n",
    format_repl,
    text,
    count=1
)

# Replace quality block
text = re.sub(
    r"// Validate quality\n\s*if \(quality[\s\S]*?return res\.status\(400\)\.json\(\{ error: 'Invalid quality parameter' \}\);\n\s*\}\n",
    quality_repl,
    text,
    count=1
)

# Replace yt-dlp block
text = re.sub(
    r"\s*const ytDlpStatus = await checkYtDlp\(\);\n\s*if \(!ytDlpStatus\.installed\)[\s\S]*?return res\.status\(500\)\.json\(\{ error: 'yt-dlp not available' \}\);\n\s*\}\n",
    ytdlp_repl,
    text,
    count=1
)

path.write_text(text)
