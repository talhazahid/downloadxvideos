/**
 * Self-hosted Facebook Video API
 * Uses yt-dlp for extraction with fallback to HTML scraping
 */

const express = require('express');
const { exec } = require('child_process');
const util = require('util');
const execAsync = util.promisify(exec);
const fetch = require('node-fetch');

const router = express.Router();

/**
 * Extract Facebook video URLs and metadata
 * @param {string} url - Facebook video/reel URL
 * @returns {Promise<Object>} Formatted response
 */
async function extractFacebookData(url) {
    try {
        // Use yt-dlp to extract Facebook data
        const cmd = `yt-dlp --force-ipv4 --impersonate chrome --dump-json --no-warnings "${url}"`;

        const { stdout, stderr } = await execAsync(cmd, {
            maxBuffer: 10 * 1024 * 1024,
            timeout: 60000
        });

        if (!stdout || stdout.trim() === '') {
            throw new Error('No data extracted from Facebook');
        }

        const data = JSON.parse(stdout);

        // Extract video URLs
        const urls = [];

        if (data.url) {
            urls.push({ url: data.url, quality: 'original' });
        }

        if (data.formats && Array.isArray(data.formats)) {
            data.formats
                .filter(f => f.url && (f.vcodec !== 'none'))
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

        const response = [{
            urls: urls.length > 0 ? urls : [{ url: data.url || data.webpage_url }],
            pictureUrl: data.thumbnail || data.thumbnails?.[0]?.url || null,
            meta: {
                title: data.title || data.description || 'Facebook Video',
                username: data.uploader || data.uploader_id || 'Unknown',
                videoId: data.id,
                viewCount: data.view_count || 0,
                likeCount: data.like_count || 0,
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
            throw new Error(`Facebook extraction failed: ${error.message}`);
        }
    }
}

/**
 * Fallback: HTML scraping for Facebook
 */
async function extractViaHtmlScraping(url) {
    const response = await fetch(url, {
        headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.9',
            'Sec-Fetch-Dest': 'document',
            'Sec-Fetch-Mode': 'navigate',
            'DNT': '1'
        },
        timeout: 30000,
        redirect: 'follow'
    });

    if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
    }

    const html = await response.text();

    // Extract video URLs from HTML
    const videoUrlPatterns = [
        /"playable_url":"([^"]+)"/g,
        /"playable_url_quality_hd":"([^"]+)"/g,
        /property="og:video"\s+content="([^"]+)"/i,
        /(https:\/\/[^"\s]*\.fbcdn\.net[^"\s]*\.mp4[^"\s]*)/g
    ];

    let videoUrl = null;
    for (const pattern of videoUrlPatterns) {
        const matches = [...html.matchAll(pattern)];
        if (matches.length > 0) {
            videoUrl = matches[0][1].replace(/\\u0025/g, '%').replace(/\\//g, '/');
            videoUrl = decodeURIComponent(videoUrl);
            break;
        }
    }

    if (!videoUrl) {
        throw new Error('No video URL found in HTML');
    }

    const titleMatch = html.match(/<title>([^<]+)<\/title>/);
    const title = titleMatch ? titleMatch[1] : 'Facebook Video';

    return [{
        urls: [{ url: videoUrl, quality: 'original' }],
        pictureUrl: null,
        meta: {
            title: title,
            username: 'Facebook User',
            videoId: url.split('/').filter(Boolean).pop()
        }
    }];
}

/**
 * API Endpoint: POST /api/facebook/links
 */
router.post('/links', async (req, res) => {
    try {
        const { url } = req.body;

        if (!url) {
            return res.status(400).json({ error: 'URL parameter is required' });
        }

        if (!url.includes('facebook.com') && !url.includes('fb.watch')) {
            return res.status(400).json({ error: 'Invalid Facebook URL' });
        }

        const result = await extractFacebookData(url);
        res.json(result);

    } catch (error) {
        console.error('Facebook API Error:', error.message);
        res.status(500).json({
            error: 'Failed to extract Facebook data',
            message: error.message
        });
    }
});

/**
 * API Endpoint: GET /api/facebook/info
 */
router.get('/info', async (req, res) => {
    try {
        const { url } = req.query;

        if (!url) {
            return res.status(400).json({ error: 'URL parameter is required' });
        }

        const result = await extractFacebookData(url);
        res.json(result);

    } catch (error) {
        console.error('Facebook Info Error:', error.message);
        res.status(500).json({
            error: 'Failed to get Facebook info',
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
        service: 'facebook-api',
        version: '1.0.0',
        timestamp: new Date().toISOString()
    });
});

module.exports = router;
