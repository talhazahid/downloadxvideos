/**
 * Self-hosted Instagram Video API
 * Replaces RapidAPI instagram120 dependency
 * Uses yt-dlp for extraction
 */

const express = require('express');
const { exec } = require('child_process');
const util = require('util');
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
        const cookiesFile = process.env.INSTAGRAM_COOKIES_FILE || process.env.IG_COOKIES_FILE || '';
        const cookiesBrowser = process.env.INSTAGRAM_COOKIES_BROWSER || '';

        let cookiesArg = '';
        if (cookiesBrowser) {
            // Use browser cookies (e.g., firefox, chrome, chromium)
            cookiesArg = `--cookies-from-browser ${cookiesBrowser}`;
        } else if (cookiesFile) {
            // Use cookies file
            cookiesArg = `--cookies "${cookiesFile}"`;
        }

        const cmd = `yt-dlp --force-ipv4 --dump-json --no-warnings ${cookiesArg} "${url}"`;

        const { stdout, stderr } = await execAsync(cmd, {
            maxBuffer: 10 * 1024 * 1024, // 10MB buffer
            timeout: 30000 // 30 second timeout
        });

        if (!stdout || stdout.trim() === '') {
            throw new Error('No data extracted from Instagram');
        }

        const data = JSON.parse(stdout);

        // Extract video URLs (handle multiple formats)
        const urls = [];

        if (data.url) {
            urls.push({ url: data.url, quality: 'original' });
        }

        if (data.formats && Array.isArray(data.formats)) {
            data.formats
                .filter(f => f.url && (f.vcodec !== 'none' || f.acodec !== 'none'))
                .forEach(f => {
                    urls.push({
                        url: f.url,
                        quality: f.format_note || f.format || 'unknown',
                        width: f.width,
                        height: f.height,
                        filesize: f.filesize
                    });
                });
        }

        // Format response to match RapidAPI structure
        const response = [{
            urls: urls.length > 0 ? urls : [{ url: data.url || data.webpage_url }],
            pictureUrl: data.thumbnail || data.thumbnails?.[0]?.url || null,
            meta: {
                title: data.title || data.description || 'Instagram Post',
                username: data.uploader || data.uploader_id || 'Unknown',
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
    const match = url.match(/\/(?:p|reel|tv)\/([A-Za-z0-9_-]+)/);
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
