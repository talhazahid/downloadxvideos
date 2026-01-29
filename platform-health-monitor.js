#!/usr/bin/env node

/**
 * Platform Health Monitor
 * Daily cron job to test all 8 supported platforms
 * Sends WhatsApp alerts if any platform fails
 */

const axios = require('axios');
const fs = require('fs').promises;
const path = require('path');

// Configuration
const CONFIG = {
    serverUrl: process.env.MONITOR_SERVER_URL || 'http://localhost:3000',
    logFile: path.join(__dirname, 'logs', 'platform-health.log'),
    discordWebhook: process.env.DISCORD_WEBHOOK || '' // Discord webhook URL
};

// Test URLs for each platform (update with valid URLs)
const TEST_URLS = {
    instagram: 'https://www.instagram.com/reel/DTgEsUmgclk/',
    tiktok: 'https://www.tiktok.com/@zachking/video/7392661844375456043',
    linkedin: 'https://www.linkedin.com/posts/activity-7289587142512607232-zQfx',
    facebook: 'https://www.facebook.com/share/v/15PCLVxRUo/',
    twitter: 'https://twitter.com/SpaceX/status/1879969665036558367',
    bilibili: 'https://www.bilibili.com/video/BV1jDUaYdEGS/',
    dailymotion: 'https://www.dailymotion.com/video/x95ij6n',
    twitch: 'https://clips.twitch.tv/GoodDistinctLarkPipeHype'
};

// Test results
const results = {
    timestamp: new Date().toISOString(),
    passed: [],
    failed: [],
    errors: {}
};

/**
 * Test a single platform
 */
async function testPlatform(platform, url) {
    console.log(`\n🔍 Testing ${platform}...`);

    try {
        // Step 1: Get video info
        const infoResponse = await axios.post(
            `${CONFIG.serverUrl}/api/video/info`,
            { url },
            {
                headers: { 'Content-Type': 'application/json' },
                timeout: 60000 // 60 seconds
            }
        );

        if (!infoResponse.data || !infoResponse.data.title) {
            throw new Error('Invalid response: missing title');
        }

        // Step 2: Verify formats available
        if (!infoResponse.data.formats || infoResponse.data.formats.length === 0) {
            throw new Error('No download formats available');
        }

        console.log(`  ✅ ${platform}: ${infoResponse.data.title.substring(0, 50)}...`);
        console.log(`     Formats: ${infoResponse.data.formats.length}, Duration: ${infoResponse.data.duration}`);

        results.passed.push({
            platform,
            url,
            title: infoResponse.data.title,
            formats: infoResponse.data.formats.length,
            duration: infoResponse.data.duration
        });

        return true;

    } catch (error) {
        const errorMsg = error.response?.data?.error || error.message || 'Unknown error';
        console.error(`  ❌ ${platform} FAILED: ${errorMsg}`);

        results.failed.push(platform);
        results.errors[platform] = {
            url,
            error: errorMsg,
            statusCode: error.response?.status || null,
            fullError: error.response?.data || error.message
        };

        return false;
    }
}

/**
 * Send Discord alert
 */
async function sendDiscordAlert() {
    if (results.failed.length === 0) {
        console.log('\n✅ All platforms passed - No Discord alert needed');
        return;
    }

    console.log(`\n📱 Sending Discord alert for ${results.failed.length} failed platform(s)...`);

    // Check if Discord webhook is configured
    if (!CONFIG.discordWebhook) {
        console.warn('⚠️  Discord webhook not configured - Set DISCORD_WEBHOOK environment variable.');
        console.log('Failed platforms:', results.failed.join(', '));
        return;
    }

    try {
        // Build Discord embed message
        const embed = {
            title: '🚨 SaveVideosPK Monitor Alert',
            color: 0xff0000, // Red color
            timestamp: new Date().toISOString(),
            fields: [
                {
                    name: '📊 Summary',
                    value: `Failed: ${results.failed.length}/${Object.keys(TEST_URLS).length} platforms`,
                    inline: false
                }
            ],
            footer: {
                text: 'SaveVideosPK Platform Monitor'
            }
        };

        // Add failed platforms
        if (results.failed.length > 0) {
            const failedText = results.failed.map(platform => {
                const err = results.errors[platform];
                return `**${platform.toUpperCase()}**\n${err.error}`;
            }).join('\n\n');

            embed.fields.push({
                name: '❌ Failed Platforms',
                value: failedText.length > 1024 ? failedText.substring(0, 1021) + '...' : failedText,
                inline: false
            });
        }

        // Add passed platforms
        if (results.passed.length > 0) {
            embed.fields.push({
                name: '✅ Passed Platforms',
                value: results.passed.map(p => p.platform).join(', '),
                inline: false
            });
        }

        // Add server info
        embed.fields.push({
            name: '🔗 Server',
            value: CONFIG.serverUrl,
            inline: false
        });

        // Send to Discord
        await axios.post(CONFIG.discordWebhook, {
            content: `@everyone Platform monitoring alert!`,
            embeds: [embed]
        });

        console.log(`✅ Discord alert sent successfully`);

    } catch (error) {
        console.error('❌ Failed to send Discord alert:', error.message);
    }
}

/**
 * Write results to log file
 */
async function writeLog() {
    try {
        const logDir = path.dirname(CONFIG.logFile);
        await fs.mkdir(logDir, { recursive: true });

        const logEntry = {
            timestamp: results.timestamp,
            summary: {
                total: Object.keys(TEST_URLS).length,
                passed: results.passed.length,
                failed: results.failed.length
            },
            passed: results.passed,
            failed: results.failed,
            errors: results.errors
        };

        const logLine = JSON.stringify(logEntry) + '\n';
        await fs.appendFile(CONFIG.logFile, logLine);
        console.log(`\n📝 Results logged to ${CONFIG.logFile}`);

    } catch (error) {
        console.error('Failed to write log:', error.message);
    }
}

/**
 * Main monitoring function
 */
async function runHealthCheck() {
    console.log('═══════════════════════════════════════════════════');
    console.log('  SaveVideosPK Platform Health Monitor');
    console.log('═══════════════════════════════════════════════════');
    console.log(`Server: ${CONFIG.serverUrl}`);
    console.log(`Testing ${Object.keys(TEST_URLS).length} platforms...\n`);

    // Test all platforms
    for (const [platform, url] of Object.entries(TEST_URLS)) {
        await testPlatform(platform, url);
        await new Promise(resolve => setTimeout(resolve, 2000)); // 2s delay between tests
    }

    // Summary
    console.log('\n═══════════════════════════════════════════════════');
    console.log('                    SUMMARY');
    console.log('═══════════════════════════════════════════════════');
    console.log(`✅ Passed: ${results.passed.length}/${Object.keys(TEST_URLS).length}`);
    console.log(`❌ Failed: ${results.failed.length}/${Object.keys(TEST_URLS).length}`);

    if (results.failed.length > 0) {
        console.log(`\nFailed platforms: ${results.failed.join(', ')}`);
    }

    // Write log
    await writeLog();

    // Send Discord alert if any failures
    await sendDiscordAlert();

    console.log('\n✅ Health check complete\n');

    // Exit with error code if any failures
    process.exit(results.failed.length > 0 ? 1 : 0);
}

// Run the health check
runHealthCheck().catch(async (error) => {
    console.error('Fatal error:', error);
    process.exit(1);
});
