/**
 * Self-hosted Dailymotion Video API
 * Uses yt-dlp for extraction with fallback to HTML scraping
 */

const express = require('express');
const { exec } = require('child_process');
const util = require('util');
const execAsync = util.promisify(exec);
const fetch = require('node-fetch');

const router = express.Router();

/**
 * Extract Dailymotion video URLs and metadata
 * @param {string} url - Dailymotion video URL
 * @returns {Promise<Object>} Formatted response
 */
async function extractDailymotionData(url) {
    try {
        // Use yt-dlp to extract Dailymotion data
        const cmd = `yt-dlp --force-ipv4 --dump-json --no-warnings "${url}"`;

        const { stdout, stderr } = await execAsync(cmd, {
            maxBuffer: 10 * 1024 * 1024,
            timeout: 30000
        });

        if (!stdout || stdout.trim() === '') {
            throw new Error('No data extracted from Dailymotion');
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
                title: data.title || data.description || 'Dailymotion Video',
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
            throw new Error(`Dailymotion extraction failed: ${error.message}`);
        }
    }
}

/**
 * Fallback: HTML scraping for Dailymotion
 */
async function extractViaHtmlScraping(url) {
    const response = await fetch(url, {
        headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.9'
        },
        timeout: 15000
    });

    if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
    }

    const html = await response.text();

    // Extract video ID and use Dailymotion's metadata API
    const videoIdMatch = url.match(/\/video\/([a-zA-Z0-9]+)/);
    if (!videoIdMatch) {
        throw new Error('Could not extract video ID from URL');
    }

    const videoId = videoIdMatch[1];

    // Fetch metadata from Dailymotion API
    const apiResponse = await fetch(`https://api.dailymotion.com/video/${videoId}?fields=title,thumbnail_url,url,views_total,created_time,duration`);
    const apiData = await apiResponse.json();

    return [{
        urls: [{ url: apiData.url || url, quality: 'original' }],
        pictureUrl: apiData.thumbnail_url || null,
        meta: {
            title: apiData.title || 'Dailymotion Video',
            username: 'Dailymotion User',
            videoId: videoId,
            viewCount: apiData.views_total || 0,
            timestamp: apiData.created_time || null,
            duration: apiData.duration || null
        }
    }];
}

/**
 * API Endpoint: POST /api/dailymotion/links
 */
router.post('/links', async (req, res) => {
    try {
        const { url } = req.body;

        if (!url) {
            return res.status(400).json({ error: 'URL parameter is required' });
        }

        if (!url.includes('dailymotion.com') && !url.includes('dai.ly')) {
            return res.status(400).json({ error: 'Invalid Dailymotion URL' });
        }

        const result = await extractDailymotionData(url);
        res.json(result);

    } catch (error) {
        console.error('Dailymotion API Error:', error.message);
        res.status(500).json({
            error: 'Failed to extract Dailymotion data',
            message: error.message
        });
    }
});

/**
 * API Endpoint: GET /api/dailymotion/info
 */
router.get('/info', async (req, res) => {
    try {
        const { url } = req.query;

        if (!url) {
            return res.status(400).json({ error: 'URL parameter is required' });
        }

        const result = await extractDailymotionData(url);
        res.json(result);

    } catch (error) {
        console.error('Dailymotion Info Error:', error.message);
        res.status(500).json({
            error: 'Failed to get Dailymotion info',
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
        service: 'dailymotion-api',
        version: '1.0.0',
        timestamp: new Date().toISOString()
    });
});

module.exports = router;
