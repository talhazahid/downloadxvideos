/**
 * Self-hosted Bilibili Video API
 * Uses yt-dlp for extraction with fallback to HTML scraping
 */

const express = require('express');
const { exec } = require('child_process');
const util = require('util');
const execAsync = util.promisify(exec);
const fetch = require('node-fetch');

const router = express.Router();

/**
 * Extract Bilibili video URLs and metadata
 * @param {string} url - Bilibili video URL
 * @returns {Promise<Object>} Formatted response
 */
async function extractBilibiliData(url) {
    try {
        // Use yt-dlp to extract Bilibili data
        const cmd = `yt-dlp --force-ipv4 --dump-json --no-warnings "${url}"`;

        const { stdout, stderr } = await execAsync(cmd, {
            maxBuffer: 10 * 1024 * 1024,
            timeout: 30000
        });

        if (!stdout || stdout.trim() === '') {
            throw new Error('No data extracted from Bilibili');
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
                title: data.title || data.description || 'Bilibili Video',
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
            throw new Error(`Bilibili extraction failed: ${error.message}`);
        }
    }
}

/**
 * Fallback: HTML scraping for Bilibili
 */
async function extractViaHtmlScraping(url) {
    const response = await fetch(url, {
        headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
            'Referer': 'https://www.bilibili.com/'
        },
        timeout: 15000
    });

    if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
    }

    const html = await response.text();

    // Extract video info from __INITIAL_STATE__ or window.__playinfo__
    const patterns = [
        /__INITIAL_STATE__=({.+?});/,
        /window\.__playinfo__=({.+?})<\/script>/,
        /"video":\s*({[^}]+})/
    ];

    let videoData = null;
    for (const pattern of patterns) {
        const match = html.match(pattern);
        if (match && match[1]) {
            try {
                videoData = JSON.parse(match[1]);
                break;
            } catch (e) {
                continue;
            }
        }
    }

    if (!videoData) {
        throw new Error('No video data found in HTML');
    }

    const titleMatch = html.match(/<title>([^<]+)<\/title>/);
    const title = titleMatch ? titleMatch[1].replace(/_哔哩哔哩_bilibili$/, '') : 'Bilibili Video';

    return [{
        urls: [{ url: url, quality: 'original' }],
        pictureUrl: null,
        meta: {
            title: title,
            username: 'Bilibili User',
            videoId: url.match(/\/video\/([^/?]+)/)?.[1] || url.split('/').pop()
        }
    }];
}

/**
 * API Endpoint: POST /api/bilibili/links
 */
router.post('/links', async (req, res) => {
    try {
        const { url } = req.body;

        if (!url) {
            return res.status(400).json({ error: 'URL parameter is required' });
        }

        if (!url.includes('bilibili.com')) {
            return res.status(400).json({ error: 'Invalid Bilibili URL' });
        }

        const result = await extractBilibiliData(url);
        res.json(result);

    } catch (error) {
        console.error('Bilibili API Error:', error.message);
        res.status(500).json({
            error: 'Failed to extract Bilibili data',
            message: error.message
        });
    }
});

/**
 * API Endpoint: GET /api/bilibili/info
 */
router.get('/info', async (req, res) => {
    try {
        const { url } = req.query;

        if (!url) {
            return res.status(400).json({ error: 'URL parameter is required' });
        }

        const result = await extractBilibiliData(url);
        res.json(result);

    } catch (error) {
        console.error('Bilibili Info Error:', error.message);
        res.status(500).json({
            error: 'Failed to get Bilibili info',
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
        service: 'bilibili-api',
        version: '1.0.0',
        timestamp: new Date().toISOString()
    });
});

module.exports = router;
