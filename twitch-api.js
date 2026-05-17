/**
 * Self-hosted Twitch Video API
 * Uses yt-dlp for extraction with fallback to HTML scraping
 */

const express = require('express');
const { exec } = require('child_process');
const util = require('util');
const execAsync = util.promisify(exec);
const fetch = require('node-fetch');

const router = express.Router();

/**
 * Extract Twitch video/clip URLs and metadata
 * @param {string} url - Twitch video/clip URL
 * @returns {Promise<Object>} Formatted response
 */
async function extractTwitchData(url) {
    try {
        // Use yt-dlp to extract Twitch data
        const cmd = `yt-dlp --force-ipv4 --dump-json --no-warnings "${url}"`;

        const { stdout, stderr } = await execAsync(cmd, {
            maxBuffer: 10 * 1024 * 1024,
            timeout: 30000
        });

        if (!stdout || stdout.trim() === '') {
            throw new Error('No data extracted from Twitch');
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
                title: data.title || data.description || 'Twitch Video',
                username: data.uploader || data.uploader_id || data.channel || 'Unknown',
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
            throw new Error(`Twitch extraction failed: ${error.message}`);
        }
    }
}

/**
 * Fallback: HTML scraping for Twitch
 */
async function extractViaHtmlScraping(url) {
    const response = await fetch(url, {
        headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.9',
            'Client-ID': 'kimne78kx3ncx6brgo4mv6wki5h1ko' // Public Twitch client ID
        },
        timeout: 15000
    });

    if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
    }

    const html = await response.text();

    // Extract video metadata from HTML
    const titleMatch = html.match(/<title>([^<]+)<\/title>/);
    const title = titleMatch ? titleMatch[1].replace(/ - Twitch$/, '') : 'Twitch Video';

    // Extract video/clip ID
    let videoId = url.match(/\/videos\/(\d+)/)?.[1];
    if (!videoId) {
        videoId = url.match(/\/clip\/([a-zA-Z0-9]+)/)?.[1];
    }
    if (!videoId) {
        videoId = url.split('/').filter(Boolean).pop();
    }

    return [{
        urls: [{ url: url, quality: 'original' }],
        pictureUrl: null,
        meta: {
            title: title,
            username: 'Twitch User',
            videoId: videoId
        }
    }];
}

/**
 * API Endpoint: POST /api/twitch/links
 */
router.post('/links', async (req, res) => {
    try {
        const { url } = req.body;

        if (!url) {
            return res.status(400).json({ error: 'URL parameter is required' });
        }

        if (!url.includes('twitch.tv')) {
            return res.status(400).json({ error: 'Invalid Twitch URL' });
        }

        const result = await extractTwitchData(url);
        res.json(result);

    } catch (error) {
        console.error('Twitch API Error:', error.message);
        res.status(500).json({
            error: 'Failed to extract Twitch data',
            message: error.message
        });
    }
});

/**
 * API Endpoint: GET /api/twitch/info
 */
router.get('/info', async (req, res) => {
    try {
        const { url } = req.query;

        if (!url) {
            return res.status(400).json({ error: 'URL parameter is required' });
        }

        const result = await extractTwitchData(url);
        res.json(result);

    } catch (error) {
        console.error('Twitch Info Error:', error.message);
        res.status(500).json({
            error: 'Failed to get Twitch info',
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
        service: 'twitch-api',
        version: '1.0.0',
        timestamp: new Date().toISOString()
    });
});

module.exports = router;
