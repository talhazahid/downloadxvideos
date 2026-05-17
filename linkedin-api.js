/**
 * Self-hosted LinkedIn Video API
 * Uses yt-dlp for extraction with fallback to HTML scraping
 */

const express = require('express');
const { exec } = require('child_process');
const util = require('util');
const execAsync = util.promisify(exec);
const fetch = require('node-fetch');

const router = express.Router();

/**
 * Extract LinkedIn video URLs and metadata
 * @param {string} url - LinkedIn video post URL
 * @returns {Promise<Object>} Formatted response
 */
async function extractLinkedInData(url) {
    try {
        // Use yt-dlp with cookies if available
        const cookiesFile = process.env.LINKEDIN_COOKIES_FILE || '';
        let cookiesArg = cookiesFile ? `--cookies "${cookiesFile}"` : '';

        const cmd = `yt-dlp --force-ipv4 --dump-json --no-warnings ${cookiesArg} "${url}"`;

        const { stdout, stderr } = await execAsync(cmd, {
            maxBuffer: 10 * 1024 * 1024,
            timeout: 30000
        });

        if (!stdout || stdout.trim() === '') {
            throw new Error('No data extracted from LinkedIn');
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
                title: data.title || data.description || 'LinkedIn Video',
                username: data.uploader || data.uploader_id || 'Unknown',
                videoId: data.id,
                viewCount: data.view_count || 0,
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
            throw new Error(`LinkedIn extraction failed: ${error.message}`);
        }
    }
}

/**
 * Fallback: HTML scraping for LinkedIn
 */
async function extractViaHtmlScraping(url) {
    const userAgents = [
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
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
                /"progressiveUrl":"([^"]+)"/,
                /property="og:video"\s+content="([^"]+)"/i,
                /property="og:video:url"\s+content="([^"]+)"/i,
                /(https:\/\/[^"\s]*dms\.licdn\.com[^"\s]*\.mp4[^"\s]*)/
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
                const titleMatch = html.match(/<title>([^<]+)<\/title>/);
                const title = titleMatch ? titleMatch[1] : 'LinkedIn Video';

                return [{
                    urls: [{ url: videoUrl, quality: 'original' }],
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

    throw new Error('HTML scraping failed for LinkedIn');
}

/**
 * API Endpoint: POST /api/linkedin/links
 */
router.post('/links', async (req, res) => {
    try {
        const { url } = req.body;

        if (!url) {
            return res.status(400).json({ error: 'URL parameter is required' });
        }

        if (!url.includes('linkedin.com')) {
            return res.status(400).json({ error: 'Invalid LinkedIn URL' });
        }

        const result = await extractLinkedInData(url);
        res.json(result);

    } catch (error) {
        console.error('LinkedIn API Error:', error.message);
        res.status(500).json({
            error: 'Failed to extract LinkedIn data',
            message: error.message
        });
    }
});

/**
 * API Endpoint: GET /api/linkedin/info
 */
router.get('/info', async (req, res) => {
    try {
        const { url } = req.query;

        if (!url) {
            return res.status(400).json({ error: 'URL parameter is required' });
        }

        const result = await extractLinkedInData(url);
        res.json(result);

    } catch (error) {
        console.error('LinkedIn Info Error:', error.message);
        res.status(500).json({
            error: 'Failed to get LinkedIn info',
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
        service: 'linkedin-api',
        version: '1.0.0',
        timestamp: new Date().toISOString()
    });
});

module.exports = router;
