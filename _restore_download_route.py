from pathlib import Path
import subprocess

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

download_section = git_text[start_idx:end_idx]

# Apply Discord notification modifications to download section
header_old = "app.post('/api/video/download', async (req, res) => {\n    let downloadId;\n    try {\n        const { url, format_id, quality } = req.body;"
header_new = "app.post('/api/video/download', async (req, res) => {\n    let downloadId;\n    let cleanUrl = '';\n    let platform = 'Unknown';\n    let rawUrl = '';\n    let formatId;\n    let qualityValue;\n    const userAgent = req.get('user-agent');\n    try {\n        const { url, format_id, quality } = req.body;\n        rawUrl = url;\n        formatId = format_id;\n        qualityValue = quality;"

download_section = download_section.replace(header_old, header_new)

# Missing URL
missing_url_old = "return res.status(400).json({ error: 'Valid URL is required' });"
missing_url_new = "notifyDiscordError({\n            endpoint: '/api/video/download',\n            status: 400,\n            error: 'Valid URL is required',\n            url: rawUrl,\n            platform,\n            ip: req.ip,\n            userAgent,\n            extraFields: buildExtraFields({ quality: qualityValue, formatId })\n        });\n        return res.status(400).json({ error: 'Valid URL is required' });"

download_section = download_section.replace(missing_url_old, missing_url_new, 1)

# Clean URL and platform
clean_old = "const cleanUrl = url.trim();"
clean_new = "cleanUrl = url.trim();\n\n        platform = detectPlatform(cleanUrl);"

download_section = download_section.replace(clean_old, clean_new, 1)

# Invalid URL
invalid_url_old = "return res.status(400).json({ error: validation.error });"
invalid_url_new = "notifyDiscordError({\n            endpoint: '/api/video/download',\n            status: 400,\n            error: validation.error,\n            url: cleanUrl,\n            platform,\n            ip: req.ip,\n            userAgent,\n            extraFields: buildExtraFields({ quality: qualityValue, formatId })\n        });\n        return res.status(400).json({ error: validation.error });"

download_section = download_section.replace(invalid_url_old, invalid_url_new, 1)

# Invalid format_id
format_old = "return res.status(400).json({ error: 'Invalid format ID' });"
format_new = "notifyDiscordError({\n            endpoint: '/api/video/download',\n            status: 400,\n            error: 'Invalid format ID',\n            url: cleanUrl,\n            platform,\n            ip: req.ip,\n            userAgent,\n            extraFields: buildExtraFields({ quality: qualityValue, formatId })\n        });\n        return res.status(400).json({ error: 'Invalid format ID' });"

download_section = download_section.replace(format_old, format_new, 1)

# Invalid quality
quality_old = "return res.status(400).json({ error: 'Invalid quality parameter' });"
quality_new = "notifyDiscordError({\n            endpoint: '/api/video/download',\n            status: 400,\n            error: 'Invalid quality parameter',\n            url: cleanUrl,\n            platform,\n            ip: req.ip,\n            userAgent,\n            extraFields: buildExtraFields({ quality: qualityValue, formatId })\n        });\n        return res.status(400).json({ error: 'Invalid quality parameter' });"

download_section = download_section.replace(quality_old, quality_new, 1)

# yt-dlp not available
ytdlp_old = "return res.status(500).json({ error: 'yt-dlp not available' });"
ytdlp_new = "notifyDiscordError({\n            endpoint: '/api/video/download',\n            status: 500,\n            error: 'yt-dlp not available',\n            url: cleanUrl,\n            platform,\n            ip: req.ip,\n            userAgent,\n            extraFields: buildExtraFields({ quality: qualityValue, formatId })\n        });\n        return res.status(500).json({ error: 'yt-dlp not available' });"

download_section = download_section.replace(ytdlp_old, ytdlp_new, 1)

# Catch block notify
catch_old = "} catch (error) {\n        logger.error(`Download error for IP ${req.ip}:`, error);"
catch_new = "} catch (error) {\n        notifyDiscordError({\n            endpoint: '/api/video/download',\n            status: 500,\n            error: error.message,\n            url: cleanUrl || rawUrl,\n            platform,\n            ip: req.ip,\n            userAgent,\n            extraFields: buildExtraFields({ quality: qualityValue, formatId, downloadId })\n        });\n        logger.error(`Download error for IP ${req.ip}:`, error);"

download_section = download_section.replace(catch_old, catch_new, 1)

# Replace current section between markers
curr_start = current_text.find(start_marker)
curr_end = current_text.find(end_marker)
if curr_start == -1 or curr_end == -1 or curr_end <= curr_start:
    raise SystemExit('Failed to locate download section in current file')

new_text = current_text[:curr_start] + download_section + current_text[curr_end:]

current_path.write_text(new_text)
