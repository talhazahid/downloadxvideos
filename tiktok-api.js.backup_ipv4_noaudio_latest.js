/**
 * Self-hosted TikTok Video API
 * Uses yt-dlp for extraction with fallback to HTML scraping
 */

const express = require('express');
const { exec } = require('child_process');
const util = require('util');
const execAsync = util.promisify(exec);
const fetch = require('node-fetch');

const router = express.Router();

/**
 * Normalize TikTok URLs (handle short URLs like vt.tiktok.com, vm.tiktok.com)
 * @param {string} url - TikTok URL
 * @returns {Promise<string>} Normalized full URL
 */
async function normalizeTikTokUrl(url) {
    // If it's already a full tiktok.com URL, return as-is
    if (url.includes('tiktok.com/@') || url.includes('tiktok.com/video/')) {
        return url;
    }

    // If it's a short URL (vt.tiktok.com, vm.tiktok.com), follow redirects
    if (url.includes('vt.tiktok.com') || url.includes('vm.tiktok.com')) {
        try {
            const response = await fetch(url, {
                method: 'HEAD',
                redirect: 'follow',
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
                }
            });
            return response.url || url;
        } catch (e) {
            console.warn('Failed to resolve short TikTok URL:', e.message);
            return url; // Return original if resolution fails
        }
    }

    return url;
}

/**
 * Extract TikTok video URLs and metadata
 * @param {string} url - TikTok video URL
 * @returns {Promise<Object>} Formatted response
 */
async function extractTikTokData(url) {
    try {
        // Normalize URL (handle short URLs)
        url = await normalizeTikTokUrl(url);

        // Use yt-dlp to extract TikTok data
        const cmd = `yt-dlp --dump-json --no-warnings "${url}"`;

        const { stdout, stderr } = await execAsync(cmd, {
            maxBuffer: 10 * 1024 * 1024,
            timeout: 30000
        });

        if (!stdout || stdout.trim() === '') {
            throw new Error('No data extracted from TikTok');
        }

        const data = JSON.parse(stdout);

        // Extract video URLs
        const urls = [];

        if (data.url) {
            urls.push({ url: data.url, quality: 'Best Available' });
        }

        if (data.formats && Array.isArray(data.formats)) {
            data.formats
                .filter(f => f.url && (f.vcodec !== 'none'))
                .forEach(f => {
                    // Normalize quality labels
                    let quality = f.format_note || f.format || 'SD Video';

                    // Map common yt-dlp formats to user-friendly names
                    if (quality.includes('1080') || f.height >= 1080) quality = 'HD (1080p)';
                    else if (quality.includes('720') || f.height >= 720) quality = 'HD (720p)';
                    else if (quality.includes('480') || f.height >= 480) quality = 'Medium (480p)';
                    else if (quality.includes('360') || f.height >= 360) quality = 'Low (360p)';
                    else if (!quality.match(/\d+p/)) quality = quality || 'SD Video';

                    urls.push({
                        url: f.url,
                        quality: quality,
                        width: f.width,
                        height: f.height,
                        filesize: f.filesize
                    });
                });
        }

        const response = [{
            urls: urls.length > 0 ? urls : [{ url: data.url || data.webpage_url }],
            pictureUrl: data.thumbnail || data.thumbnails?.[0]?.url || null,
            meta: {
                title: data.title || data.description || 'TikTok Video',
                username: data.uploader || data.uploader_id || data.creator || 'Unknown',
                videoId: data.id,
                likeCount: data.like_count || 0,
                viewCount: data.view_count || 0,
                commentCount: data.comment_count || 0,
                shareCount: data.repost_count || 0,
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
        // Try HTML scraping as fallback
        try {
            return await extractViaHtmlScraping(url);
        } catch (scrapingError) {
            throw new Error(`TikTok extraction failed: ${error.message}`);
        }
    }
}

/**
 * Fallback: HTML scraping for TikTok
 */
async function extractViaHtmlScraping(url) {
    const userAgents = [
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1'
    ];

    for (const ua of userAgents) {
        try {
            const response = await fetch(url, {
                headers: {
                    'User-Agent': ua,
                    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                    'Accept-Language': 'en-US,en;q=0.9',
                },
                timeout: 15000
            });

            if (!response.ok) continue;

            const html = await response.text();

            // Extract video URL patterns
            const patterns = [
                /"downloadAddr":"([^"]+)"/,
                /"playAddr":"([^"]+)"/,
                /property="og:video"\s+content="([^"]+)"/i,
                /(https:\/\/[^"\s]*v\d+\.tiktokcdn\.com[^"\s]*\.mp4[^"\s]*)/
            ];

            let videoUrl = null;
            for (const pattern of patterns) {
                const match = html.match(pattern);
                if (match && match[1]) {
                    videoUrl = match[1].replace(/\\u002F/g, '/');
                    break;
                }
            }

            if (videoUrl) {
                // Extract metadata
                const titleMatch = html.match(/<title>([^<]+)<\/title>/);
                const title = titleMatch ? titleMatch[1] : 'TikTok Video';

                return [{
                    urls: [{ url: videoUrl, quality: 'Best Available' }],
                    pictureUrl: null,
                    meta: {
                        title: title,
                        username: 'Unknown',
                        videoId: url.split('/').filter(Boolean).pop()
                    }
                }];
            }
        } catch (err) {
            continue;
        }
    }

    throw new Error('HTML scraping failed for TikTok');
}

/**
 * API Endpoint: POST /api/tiktok/links
 */
router.post('/links', async (req, res) => {
    try {
        const { url } = req.body;

        if (!url) {
            return res.status(400).json({ error: 'URL parameter is required' });
        }

        if (!url.includes('tiktok.com')) {
            return res.status(400).json({ error: 'Invalid TikTok URL' });
        }

        const result = await extractTikTokData(url);
        res.json(result);

    } catch (error) {
        console.error('TikTok API Error:', error.message);
        res.status(500).json({
            error: 'Failed to extract TikTok data',
            message: error.message
        });
    }
});

/**
 * API Endpoint: GET /api/tiktok/info
 */
router.get('/info', async (req, res) => {
    try {
        const { url } = req.query;

        if (!url) {
            return res.status(400).json({ error: 'URL parameter is required' });
        }

        const result = await extractTikTokData(url);
        res.json(result);

    } catch (error) {
        console.error('TikTok Info Error:', error.message);
        res.status(500).json({
            error: 'Failed to get TikTok info',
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
        service: 'tiktok-api',
        version: '1.0.0',
        timestamp: new Date().toISOString()
    });
});

module.exports = router;
