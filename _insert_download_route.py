from pathlib import Path
import subprocess
import re

repo_dir = Path('/home/ubuntu/savevideospk')
current_path = repo_dir / 'server.js'
current_text = current_path.read_text()

# Get git version of server.js
try:
    git_text = subprocess.check_output(['git', '-C', str(repo_dir), 'show', 'HEAD:server.js'], text=True)
except subprocess.CalledProcessError as e:
    raise SystemExit(f'Failed to read git version: {e}')

start_marker = '// Download video with enhanced validation and security'
end_marker = '// Secure file serving'

start_idx = git_text.find(start_marker)
end_idx = git_text.find(end_marker)
if start_idx == -1 or end_idx == -1 or end_idx <= start_idx:
    raise SystemExit('Failed to locate download section in git version')

# Extract download section from git
section = git_text[start_idx:end_idx]

# Apply Discord notification modifications to download section
header_old = "app.post('/api/video/download', async (req, res) => {\n    let downloadId;\n    try {\n        const { url, format_id, quality } = req.body;"
header_new = "app.post('/api/video/download', async (req, res) => {\n    let downloadId;\n    let cleanUrl = '';\n    let platform = 'Unknown';\n    let rawUrl = '';\n    let formatId;\n    let qualityValue;\n    const userAgent = req.get('user-agent');\n    try {\n        const { url, format_id, quality } = req.body;\n        rawUrl = url;\n        formatId = format_id;\n        qualityValue = quality;"
section = section.replace(header_old, header_new)

missing_url_old = "return res.status(400).json({ error: 'Valid URL is required' });"
missing_url_new = "notifyDiscordError({\n            endpoint: '/api/video/download',\n            status: 400,\n            error: 'Valid URL is required',\n            url: rawUrl,\n            platform,\n            ip: req.ip,\n            userAgent,\n            extraFields: buildExtraFields({ quality: qualityValue, formatId })\n        });\n        return res.status(400).json({ error: 'Valid URL is required' });"
section = section.replace(missing_url_old, missing_url_new, 1)

clean_old = "const cleanUrl = url.trim();"
clean_new = "cleanUrl = url.trim();\n\n        platform = detectPlatform(cleanUrl);"
section = section.replace(clean_old, clean_new, 1)

invalid_url_old = "return res.status(400).json({ error: validation.error });"
invalid_url_new = "notifyDiscordError({\n            endpoint: '/api/video/download',\n            status: 400,\n            error: validation.error,\n            url: cleanUrl,\n            platform,\n            ip: req.ip,\n            userAgent,\n            extraFields: buildExtraFields({ quality: qualityValue, formatId })\n        });\n        return res.status(400).json({ error: validation.error });"
section = section.replace(invalid_url_old, invalid_url_new, 1)

format_old = "return res.status(400).json({ error: 'Invalid format ID' });"
format_new = "notifyDiscordError({\n            endpoint: '/api/video/download',\n            status: 400,\n            error: 'Invalid format ID',\n            url: cleanUrl,\n            platform,\n            ip: req.ip,\n            userAgent,\n            extraFields: buildExtraFields({ quality: qualityValue, formatId })\n        });\n        return res.status(400).json({ error: 'Invalid format ID' });"
section = section.replace(format_old, format_new, 1)

quality_old = "return res.status(400).json({ error: 'Invalid quality parameter' });"
quality_new = "notifyDiscordError({\n            endpoint: '/api/video/download',\n            status: 400,\n            error: 'Invalid quality parameter',\n            url: cleanUrl,\n            platform,\n            ip: req.ip,\n            userAgent,\n            extraFields: buildExtraFields({ quality: qualityValue, formatId })\n        });\n        return res.status(400).json({ error: 'Invalid quality parameter' });"
section = section.replace(quality_old, quality_new, 1)

ytdlp_old = "return res.status(500).json({ error: 'yt-dlp not available' });"
ytdlp_new = "notifyDiscordError({\n            endpoint: '/api/video/download',\n            status: 500,\n            error: 'yt-dlp not available',\n            url: cleanUrl,\n            platform,\n            ip: req.ip,\n            userAgent,\n            extraFields: buildExtraFields({ quality: qualityValue, formatId })\n        });\n        return res.status(500).json({ error: 'yt-dlp not available' });"
section = section.replace(ytdlp_old, ytdlp_new, 1)

catch_old = "} catch (error) {\n        logger.error(`Download error for IP ${req.ip}:`, error);"
catch_new = "} catch (error) {\n        notifyDiscordError({\n            endpoint: '/api/video/download',\n            status: 500,\n            error: error.message,\n            url: cleanUrl || rawUrl,\n            platform,\n            ip: req.ip,\n            userAgent,\n            extraFields: buildExtraFields({ quality: qualityValue, formatId, downloadId })\n        });\n        logger.error(`Download error for IP ${req.ip}:`, error);"
section = section.replace(catch_old, catch_new, 1)

# Find insertion point after sanitizeFilename in current file
sanitize_match = re.search(r"function sanitizeFilename[\s\S]*?\n\}", current_text)
if not sanitize_match:
    raise SystemExit('sanitizeFilename function not found in current file')

insert_start = sanitize_match.end()
secure_idx = current_text.find(end_marker, insert_start)
if secure_idx == -1:
    raise SystemExit('Secure file serving marker not found in current file')

new_text = current_text[:insert_start] + "\n\n" + section + current_text[secure_idx:]

current_path.write_text(new_text)
