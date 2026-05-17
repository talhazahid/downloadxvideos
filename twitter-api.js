/**
 * Self-hosted Twitter/X Video API
 * Uses yt-dlp for extraction with fallback to HTML scraping
 */

const express = require('express');
const { exec } = require('child_process');
const util = require('util');
const execAsync = util.promisify(exec);
const fetch = require('node-fetch');

const router = express.Router();

/**
 * Extract Twitter/X video URLs and metadata
 * @param {string} url - Twitter/X video post URL
 * @returns {Promise<Object>} Formatted response
 */
async function extractTwitterData(url) {
    try {
        // Use yt-dlp to extract Twitter data
        const cmd = `yt-dlp --force-ipv4 --dump-json --no-warnings "${url}"`;

        const { stdout, stderr } = await execAsync(cmd, {
            maxBuffer: 10 * 1024 * 1024,
            timeout: 30000
        });

        if (!stdout || stdout.trim() === '') {
            throw new Error('No data extracted from Twitter');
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
                        filesize: f.filesize,
                        bitrate: f.tbr
                    });
                });
        }

        const response = [{
            urls: urls.length > 0 ? urls : [{ url: data.url || data.webpage_url }],
            pictureUrl: data.thumbnail || data.thumbnails?.[0]?.url || null,
            meta: {
                title: data.title || data.description || 'Twitter Video',
                username: data.uploader || data.uploader_id || 'Unknown',
                videoId: data.id,
                viewCount: data.view_count || 0,
                likeCount: data.like_count || 0,
                retweetCount: data.repost_count || 0,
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
        // Try third-party API as fallback
        try {
            return await extractViaThirdPartyAPI(url);
        } catch (apiError) {
            throw new Error(`Twitter extraction failed: ${error.message}`);
        }
    }
}

/**
 * Fallback: Use third-party Twitter API
 */
async function extractViaThirdPartyAPI(url) {
    // Use a third-party Twitter downloader API
    const apiUrl = `https://twitter-video-downloader-api.p.rapidapi.com/twitter-video-download?url=${encodeURIComponent(url)}`;

    const response = await fetch(apiUrl, {
        headers: {
            'X-RapidAPI-Key': process.env.RAPIDAPI_KEY || '',
            'X-RapidAPI-Host': 'twitter-video-downloader-api.p.rapidapi.com'
        },
        timeout: 15000
    });

    if (!response.ok) {
        throw new Error(`API request failed: ${response.status}`);
    }

    const data = await response.json();

    if (!data || !data.download) {
        throw new Error('No video data in API response');
    }

    const urls = data.download.map((item, index) => ({
        url: item.url,
        quality: item.quality || `variant_${index}`,
        filesize: item.size || null
    }));

    return [{
        urls: urls,
        pictureUrl: data.thumbnail || null,
        meta: {
            title: data.title || 'Twitter Video',
            username: data.user?.name || 'Unknown',
            videoId: url.split('/').filter(Boolean).pop()
        }
    }];
}

/**
 * API Endpoint: POST /api/twitter/links
 */
router.post('/links', async (req, res) => {
    try {
        const { url } = req.body;

        if (!url) {
            return res.status(400).json({ error: 'URL parameter is required' });
        }

        if (!url.includes('twitter.com') && !url.includes('x.com')) {
            return res.status(400).json({ error: 'Invalid Twitter/X URL' });
        }

        const result = await extractTwitterData(url);
        res.json(result);

    } catch (error) {
        console.error('Twitter API Error:', error.message);
        res.status(500).json({
            error: 'Failed to extract Twitter data',
            message: error.message
        });
    }
});

/**
 * API Endpoint: GET /api/twitter/info
 */
router.get('/info', async (req, res) => {
    try {
        const { url } = req.query;

        if (!url) {
            return res.status(400).json({ error: 'URL parameter is required' });
        }

        const result = await extractTwitterData(url);
        res.json(result);

    } catch (error) {
        console.error('Twitter Info Error:', error.message);
        res.status(500).json({
            error: 'Failed to get Twitter info',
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
        service: 'twitter-api',
        version: '1.0.0',
        timestamp: new Date().toISOString()
    });
});

module.exports = router;
