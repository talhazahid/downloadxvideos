/**
 * Self-hosted Instagram Video API
 * Replaces RapidAPI instagram120 dependency
 * Uses yt-dlp for extraction
 */

const express = require('express');
const { exec } = require('child_process');
const util = require('util');
const fs = require('fs');
const path = require('path');
const execAsync = util.promisify(exec);

const router = express.Router();

/**
 * Extract Instagram video/image URLs and metadata
 * @param {string} url - Instagram post/reel/story URL
 * @returns {Promise<Object>} Formatted response matching RapidAPI structure
 */
async function extractInstagramData(url) {
    try {
        // Use yt-dlp to extract Instagram data with cookies if available
        const cookiesFile = (process.env.INSTAGRAM_COOKIES_FILE || process.env.IG_COOKIES_FILE || '').trim();
        const cookiesBrowser = process.env.INSTAGRAM_COOKIES_BROWSER || '';

        let cookiesArg = '';
        if (cookiesBrowser) {
            // Use browser cookies (e.g., firefox, chrome, chromium)
            cookiesArg = `--cookies-from-browser ${cookiesBrowser}`;
        } else if (cookiesFile) {
            // Use cookies file. Resolve relative paths from this service directory for reliability.
            const resolvedCookiesPath = path.isAbsolute(cookiesFile) ? cookiesFile : path.join(__dirname, cookiesFile);
            cookiesArg = fs.existsSync(resolvedCookiesPath)
                ? `--cookies "${resolvedCookiesPath}"`
                : `--cookies "${cookiesFile}"`;
        }

        // NOTE: Stories and carousels output multiple entries; --dump-single-json keeps this parseable.
        const cmd = `yt-dlp --force-ipv4 --dump-single-json --no-warnings ${cookiesArg} "${url}"`;

        const { stdout, stderr } = await execAsync(cmd, {
            maxBuffer: 25 * 1024 * 1024, // 25MB buffer (stories/carousels can be larger)
            timeout: 30000 // 30 second timeout
        });

        if (!stdout || stdout.trim() === '') {
            throw new Error('No data extracted from Instagram');
        }

        const trimmed = stdout.trim();
        const jsonStart = trimmed.indexOf('{');
        if (jsonStart < 0) {
            throw new Error('No JSON output from yt-dlp');
        }
        const data = JSON.parse(trimmed.slice(jsonStart));

        // Extract URLs (stories/carousels can contain multiple items)
        const urls = [];
        const seen = new Set();

        const isImageExt = (ext = '') => {
            const value = String(ext || '').toLowerCase();
            return ['jpg', 'jpeg', 'png', 'webp'].includes(value);
        };

        const isImageUrl = (value = '') => {
            return /\.(jpg|jpeg|png|webp)(\?|$)/i.test(String(value || ''));
        };

        const pushUrl = (item) => {
            if (!item || !item.url) return;
            const u = String(item.url);
            if (!u.startsWith('http')) return;
            if (seen.has(u)) return;
            seen.add(u);
            urls.push(item);
        };

        const pickBestVideoFormat = (formats = []) => {
            const list = Array.isArray(formats) ? formats : [];
            const muxed = list.filter(f => f?.url && f.vcodec !== 'none' && f.acodec !== 'none');
            const videoOnly = list.filter(f => f?.url && f.vcodec !== 'none');
            const candidates = (muxed.length > 0 ? muxed : videoOnly)
                .sort((a, b) => {
                    const byHeight = (b?.height || 0) - (a?.height || 0);
                    if (byHeight !== 0) return byHeight;
                    return (b?.tbr || 0) - (a?.tbr || 0);
                });
            return candidates[0] || null;
        };

        const pickBestImageFormat = (formats = []) => {
            const list = Array.isArray(formats) ? formats : [];
            return list.find(f => f?.url && (isImageExt(f.ext) || isImageUrl(f.url))) || null;
        };

        const extractFromEntry = (entry = {}, index = 1) => {
            const formats = Array.isArray(entry?.formats) ? entry.formats : [];

            // Prefer muxed video URL when available, otherwise fall back.
            const bestVideo = pickBestVideoFormat(formats);
            if (bestVideo?.url) {
                const height = bestVideo.height || entry.height || null;
                const width = bestVideo.width || entry.width || null;
                pushUrl({
                    url: bestVideo.url,
                    quality: `slide_${index}${height ? `_${height}p` : ''}`,
                    width,
                    height,
                    filesize: bestVideo.filesize
                });
                return;
            }

            const bestImage = pickBestImageFormat(formats);
            if (bestImage?.url) {
                pushUrl({
                    url: bestImage.url,
                    quality: `slide_${index}_image`,
                    width: bestImage.width || entry.width || null,
                    height: bestImage.height || entry.height || null,
                    filesize: bestImage.filesize
                });
                return;
            }

            if (entry.url) {
                pushUrl({ url: entry.url, quality: `slide_${index}` });
            }
        };

        const entries = Array.isArray(data.entries) ? data.entries : [];
        if (entries.length > 0) {
            entries.forEach((entry, idx) => extractFromEntry(entry, idx + 1));
        } else {
            if (data.url) {
                pushUrl({ url: data.url, quality: 'original' });
            }

            if (data.formats && Array.isArray(data.formats)) {
                // Keep compatibility with the previous response shape for single videos.
                data.formats
                    .filter(f => f.url && (f.vcodec !== 'none' || f.acodec !== 'none'))
                    .forEach(f => {
                        pushUrl({
                            url: f.url,
                            quality: f.format_note || f.format || 'unknown',
                            width: f.width,
                            height: f.height,
                            filesize: f.filesize
                        });
                    });
            }
        }

        const metaSource = entries.length > 0 ? (entries[0] || data) : data;
        const pictureUrl =
            data.thumbnail ||
            data.thumbnails?.[0]?.url ||
            metaSource?.thumbnail ||
            metaSource?.thumbnails?.[0]?.url ||
            null;

        // Format response to match RapidAPI structure
        const response = [{
            urls: urls.length > 0 ? urls : [{ url: data.url || data.webpage_url || url }],
            pictureUrl,
            meta: {
                title: data.title || data.description || 'Instagram Post',
                username: metaSource?.uploader || metaSource?.uploader_id || data.uploader || data.uploader_id || 'Unknown',
                shortcode: extractShortcode(url),
                likeCount: data.like_count || 0,
                viewCount: data.view_count || 0,
                commentCount: data.comment_count || 0,
                timestamp: data.timestamp || null,
                duration: data.duration || null
            },
            raw: {
                id: data.id,
                webpage_url: data.webpage_url,
                extractor: data.extractor
            }
        }];

        return response;

    } catch (error) {
        // Try alternative extraction method using Instagram embed API
        try {
            return await extractViaEmbedAPI(url);
        } catch (embedError) {
            throw new Error(`Instagram extraction failed: ${error.message}`);
        }
    }
}

/**
 * Fallback: Use Instagram's oEmbed API
 */
async function extractViaEmbedAPI(url) {
    const https = require('https');

    return new Promise((resolve, reject) => {
        const embedUrl = `https://api.instagram.com/oembed/?url=${encodeURIComponent(url)}`;

        https.get(embedUrl, (res) => {
            let data = '';

            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    const json = JSON.parse(data);

                    // oEmbed doesn't give direct video URL, but gives metadata
                    resolve([{
                        urls: [{ url: url }], // Return original URL, will need yt-dlp later
                        pictureUrl: json.thumbnail_url || null,
                        meta: {
                            title: json.title || 'Instagram Post',
                            username: json.author_name || 'Unknown',
                            shortcode: extractShortcode(url),
                            likeCount: 0,
                            viewCount: 0
                        }
                    }]);
                } catch (e) {
                    reject(new Error('oEmbed parsing failed'));
                }
            });
        }).on('error', reject);
    });
}

/**
 * Extract shortcode from Instagram URL
 */
function extractShortcode(url) {
    const match = url.match(/\/(?:p|reel|tv)\/([A-Za-z0-9_-]+)/) || url.match(/\/stories\/[^/]+\/(\d+)/);
    return match ? match[1] : url.split('/').filter(Boolean).pop();
}

/**
 * API Endpoint: POST /api/instagram/links
 * Matches RapidAPI instagram120 structure
 */
router.post('/links', async (req, res) => {
    try {
        const { url } = req.body;

        if (!url) {
            return res.status(400).json({ error: 'URL parameter is required' });
        }

        // Validate Instagram URL
        if (!url.includes('instagram.com')) {
            return res.status(400).json({ error: 'Invalid Instagram URL' });
        }

        const result = await extractInstagramData(url);
        res.json(result);

    } catch (error) {
        console.error('Instagram API Error:', error.message);
        res.status(500).json({
            error: 'Failed to extract Instagram data',
            message: error.message
        });
    }
});

/**
 * API Endpoint: GET /api/instagram/info
 * Get Instagram post info without downloading
 */
router.get('/info', async (req, res) => {
    try {
        const { url } = req.query;

        if (!url) {
            return res.status(400).json({ error: 'URL parameter is required' });
        }

        const result = await extractInstagramData(url);
        res.json(result);

    } catch (error) {
        console.error('Instagram Info Error:', error.message);
        res.status(500).json({
            error: 'Failed to get Instagram info',
            message: error.message
        });
    }
});

/**
 * Health check endpoint
 */
router.get('/health', (req, res) => {
    res.json({
        status: 'ok',
        service: 'instagram-api',
        version: '1.0.0',
        timestamp: new Date().toISOString()
    });
});

module.exports = router;
