const redis = require('redis');

// Create Redis client with v4 style API
const client = redis.createClient({
    socket: {
        host: 'localhost',
        port: 6379
    }
});

client.on('error', (err) => {
    console.error('Redis Client Error:', err);
});

client.on('connect', () => {
    console.log('✅ Connected to Redis for stats tracking');
});

// Connect to Redis
client.connect().catch(err => {
    console.error('Failed to connect to Redis:', err);
});

// Stats tracking functions
const stats = {
    // Track a successful download
    async trackDownload(platform, fileSize) {
        try {
            // Increment total downloads
            await client.incr('stats:total_downloads');

            // Increment total size (in bytes)
            await client.incrBy('stats:total_size_bytes', fileSize);

            // Increment platform-specific downloads
            await client.hIncrBy('stats:platform_downloads', platform, 1);

            // Increment platform-specific size
            await client.hIncrBy('stats:platform_size_bytes', platform, fileSize);

            console.log(`[STATS] Tracked download: ${platform} | Size: ${fileSize} bytes`);
        } catch (error) {
            console.error('Error tracking download stats:', error);
        }
    },

    // Get all stats
    async getStats() {
        try {
            const totalDownloads = await client.get('stats:total_downloads');
            const totalSizeBytes = await client.get('stats:total_size_bytes');
            const platformDownloads = await client.hGetAll('stats:platform_downloads');
            const platformSizeBytes = await client.hGetAll('stats:platform_size_bytes');

            return {
                total_downloads: parseInt(totalDownloads || 0),
                total_size_bytes: parseInt(totalSizeBytes || 0),
                total_size_mb: ((parseInt(totalSizeBytes || 0)) / (1024 * 1024)).toFixed(2),
                total_size_gb: ((parseInt(totalSizeBytes || 0)) / (1024 * 1024 * 1024)).toFixed(3),
                platform_stats: this._mergePlatformStats(platformDownloads, platformSizeBytes),
                last_updated: new Date().toISOString()
            };
        } catch (error) {
            console.error('Error getting stats:', error);
            return {
                total_downloads: 0,
                total_size_bytes: 0,
                total_size_mb: 0,
                total_size_gb: 0,
                platform_stats: {},
                error: 'Failed to retrieve stats'
            };
        }
    },

    // Helper to merge platform stats
    _mergePlatformStats(downloads, sizes) {
        // Only include platforms actually shown in the menu
        const platforms = [
            'facebook',
            'instagram',
            'tiktok',
            'twitter/x',
            'linkedin',
            'dailymotion',
            'twitch',
            'bilibili'
        ];

        const stats = {};
        platforms.forEach(platform => {
            const sizeBytes = parseInt(sizes?.[platform] || 0);
            const sizeMB = (sizeBytes / (1024 * 1024)).toFixed(2);
            stats[platform] = {
                downloads: parseInt(downloads?.[platform] || 0),
                size_bytes: sizeBytes,
                size_mb: sizeMB
            };
        });

        return stats;
    },

    // Reset stats (for testing)
    async resetStats() {
        try {
            await client.flushDb();
            console.log('[STATS] All stats reset');
        } catch (error) {
            console.error('Error resetting stats:', error);
        }
    }
};

module.exports = { stats, client };
