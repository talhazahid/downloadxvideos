/**
 * Self-hosted TikTok Video API
 * Uses yt-dlp for extraction with fallback to HTML scraping
 */

const express = require('express');
const { exec } = require('child_process');
const util = require('util');
const execAsync = util.promisify(exec);
const fetch = require('node-fetch');
const proxyManager = require('./proxy-manager');
const USE_PROXY = process.env.USE_PROXY === 'true';
const USE_PROXY_STRICT = process.env.USE_PROXY_STRICT === 'true';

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
    const strategies = [];
    const proxyAttempts = USE_PROXY ? 3 : 0;
    const usedProxies = new Set();
    
    // Add proxy strategies if enabled
    if (proxyAttempts > 0) {
        for (let i = 0; i < proxyAttempts; i++) {
            const attemptIndex = i + 1;
            strategies.push({
                label: `proxy attempt ${attemptIndex}/${proxyAttempts}`,
                run: async () => {
                    const proxy = proxyManager.getRandomProxy({ exclude: usedProxies });
                    if (!proxy) throw new Error('No proxy available');
                    usedProxies.add(proxy);
                    const cmd = `yt-dlp --force-ipv4 --proxy "${proxy}" --socket-timeout 10 --dump-json --no-warnings "${url}"`;
                    return execAsync(cmd, { maxBuffer: 10 * 1024 * 1024, timeout: 20000 });
                }
            });
        }
    }
    
    // Add direct connection as fallback unless strict mode is enabled
    if (!USE_PROXY_STRICT) {
        strategies.push({
            label: 'direct connection',
            run: async () => {
                console.log('[TikTok] Using direct connection (no proxy)');
                const cmd = `yt-dlp --force-ipv4 --dump-json --no-warnings "${url}"`;
                return execAsync(cmd, { maxBuffer: 10 * 1024 * 1024, timeout: 30000 });
            }
        });
    }

    let lastError;
    for (let i = 0; i < strategies.length; i++) {
        const strategy = strategies[i];
        try {
            url = await normalizeTikTokUrl(url);
            console.log(`[TikTok] Trying ${strategy.label}...`);
            const { stdout } = await strategy.run();
            if (!stdout || stdout.trim() === '') {
                throw new Error('No data extracted from TikTok');
            }
            const data = JSON.parse(stdout);

            const urls = [];
            if (data.url) {
                urls.push({ url: data.url, quality: 'Best Available' });
            }
            if (data.formats && Array.isArray(data.formats)) {
                data.formats
                    .filter(f => f.url && (f.vcodec !== 'none'))
                    .forEach(f => {
                        let quality = f.format_note || f.format || 'SD Video';
                        if (quality.includes('1080') || f.height >= 1080) quality = 'HD (1080p)';
                        else if (quality.includes('720') || f.height >= 720) quality = 'HD (720p)';
                        else if (quality.includes('480') || f.height >= 480) quality = 'Medium (480p)';
                        else if (quality.includes('360') || f.height >= 360) quality = 'Low (360p)';
                        else if (!quality.match(/\d+p/)) quality = quality || 'SD Video';

                        urls.push({ url: f.url, quality, width: f.width, height: f.height, filesize: f.filesize });
                    });
            }

            return [{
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
                raw: { id: data.id, webpage_url: data.webpage_url, extractor: data.extractor }
            }];
        } catch (error) {
            console.warn(`TikTok extraction ${strategy.label} failed: ${error.message}`);
            lastError = error;
            continue;
        }
    }

    if (USE_PROXY_STRICT) {
        throw new Error(`TikTok extraction failed using proxies only: ${lastError ? lastError.message : 'No proxy strategy succeeded'}`);
    }

    // All strategies failed, try HTML scraping
    try {
        return await extractViaHtmlScraping(url);
    } catch (scrapingError) {
        throw new Error(`TikTok extraction failed: ${lastError ? lastError.message : scrapingError.message}`);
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
