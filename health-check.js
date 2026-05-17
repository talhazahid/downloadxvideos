#!/usr/bin/env node

/**
 * Automated Health Check & Auto-Fix Script
 * Runs every 30 minutes to ensure video downloader is working
 * Automatically fixes common issues
 */

const { exec, spawn } = require('child_process');
const util = require('util');
const fs = require('fs');
const path = require('path');
const https = require('https');

const execAsync = util.promisify(exec);

// Configuration
const CONFIG = {
    CHECK_INTERVAL: 30 * 60 * 1000, // 30 minutes
    LOG_FILE: path.join(__dirname, 'logs', 'health-check.log'),
    TEST_URLS: {
        instagram: 'https://www.instagram.com/reel/DMALrgctTXa/?igsh=anQ1YmRwd3puNWhu',
        tiktok: 'https://www.tiktok.com/@example/video/123',
        youtube: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        facebook: 'https://www.facebook.com/example/posts/123'
    },
    API_BASE: 'http://localhost:3000',
    RESTART_THRESHOLD: 3, // Restart server if 3 tests fail
    YTDLP_CHECK_INTERVAL: 12, // Check yt-dlp updates every 12 hours
};

// Logging
function log(message, level = 'INFO') {
    const timestamp = new Date().toISOString();
    const logMessage = `[${timestamp}] [${level}] ${message}`;
    console.log(logMessage);

    // Append to log file
    try {
        if (!fs.existsSync(path.dirname(CONFIG.LOG_FILE))) {
            fs.mkdirSync(path.dirname(CONFIG.LOG_FILE), { recursive: true });
        }
        fs.appendFileSync(CONFIG.LOG_FILE, logMessage + '\n');
    } catch (e) {
        console.error('Failed to write to log file:', e.message);
    }
}

/**
 * Check if server is running
 */
async function checkServerHealth() {
    try {
        const { stdout } = await execAsync('curl -s http://localhost:3000/api/health 2>&1 | head -c 100');
        return stdout.includes('status') || stdout.includes('ok');
    } catch (e) {
        log(`Server health check failed: ${e.message}`, 'WARN');
        return false;
    }
}

/**
 * Test platform video extraction
 */
async function testPlatform(platform, url) {
    try {
        const response = await new Promise((resolve, reject) => {
            const postData = JSON.stringify({ url });

            const options = {
                hostname: 'localhost',
                port: 3000,
                path: '/api/video/info',
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Content-Length': postData.length,
                    'Connection': 'close'
                },
                timeout: 15000
            };

            const req = require('http').request(options, (res) => {
                let data = '';
                res.on('data', chunk => data += chunk);
                res.on('end', () => resolve({ status: res.statusCode, data }));
            });

            req.on('error', reject);
            req.on('timeout', () => {
                req.destroy();
                reject(new Error('Request timeout'));
            });

            req.write(postData);
            req.end();
        });

        if (response.status === 200) {
            const jsonData = JSON.parse(response.data);
            const success = !jsonData.error && jsonData.platform;
            log(`✅ ${platform}: SUCCESS`, success ? 'INFO' : 'WARN');
            return success;
        } else {
            log(`❌ ${platform}: HTTP ${response.status}`, 'WARN');
            return false;
        }
    } catch (e) {
        log(`❌ ${platform}: ${e.message}`, 'WARN');
        return false;
    }
}

/**
 * Test all platforms
 */
async function testAllPlatforms() {
    log('🔍 Testing all platforms...', 'INFO');
    const results = {};

    // Test Instagram (most important)
    results.instagram = await testPlatform('Instagram', CONFIG.TEST_URLS.instagram);

    // Quick test for other platforms
    if (results.instagram) {
        results.tiktok = await testPlatform('TikTok', CONFIG.TEST_URLS.tiktok);
        results.youtube = await testPlatform('YouTube', CONFIG.TEST_URLS.youtube);
    }

    const passed = Object.values(results).filter(r => r).length;
    const total = Object.values(results).length;

    log(`Platform tests: ${passed}/${total} passed`, passed >= 2 ? 'INFO' : 'WARN');
    return results;
}

/**
 * Restart server gracefully
 */
async function restartServer() {
    try {
        log('🔄 Restarting server...', 'INFO');
        await execAsync('pm2 restart video-downloader');
        await new Promise(resolve => setTimeout(resolve, 3000)); // Wait for restart

        const isHealthy = await checkServerHealth();
        if (isHealthy) {
            log('✅ Server restarted successfully', 'INFO');
            return true;
        } else {
            log('❌ Server restart failed - health check did not pass', 'ERROR');
            return false;
        }
    } catch (e) {
        log(`❌ Failed to restart server: ${e.message}`, 'ERROR');
        return false;
    }
}

/**
 * Check and update yt-dlp if needed
 */
async function checkAndUpdateYtDlp() {
    try {
        log('🔍 Checking yt-dlp version...', 'INFO');

        const { stdout: currentVersion } = await execAsync('yt-dlp --version 2>&1 | head -1');
        const { stdout: latestVersion } = await execAsync('pip3 show yt-dlp 2>&1 | grep Version');

        log(`Current yt-dlp: ${currentVersion.trim()}`, 'INFO');

        // Extract version numbers
        const currentVer = currentVersion.trim().match(/\d+\.\d+\.\d+/)?.[0];

        // Check if update is available (compare online)
        try {
            const hasUpdate = await new Promise((resolve) => {
                https.get('https://api.github.com/repos/yt-dlp/yt-dlp/releases/latest', {
                    headers: { 'User-Agent': 'SaveVideos-HealthCheck' }
                }, (res) => {
                    let data = '';
                    res.on('data', chunk => data += chunk);
                    res.on('end', () => {
                        try {
                            const release = JSON.parse(data);
                            const latestVer = release.tag_name.replace('v', '').trim();
                            const needsUpdate = latestVer !== currentVer;
                            resolve(needsUpdate);
                        } catch (e) {
                            resolve(false);
                        }
                    });
                }).on('error', () => resolve(false));
            });

            if (hasUpdate) {
                log('⬆️ yt-dlp update available! Updating...', 'INFO');
                await execAsync('pip3 install --upgrade --break-system-packages yt-dlp 2>&1');
                log('✅ yt-dlp updated successfully', 'INFO');
                return true;
            } else {
                log('✅ yt-dlp is up to date', 'INFO');
                return false;
            }
        } catch (e) {
            log(`⚠️ Could not check for updates: ${e.message}`, 'WARN');
            return false;
        }
    } catch (e) {
        log(`❌ yt-dlp check failed: ${e.message}`, 'ERROR');
        return false;
    }
}

/**
 * Check server logs for errors
 */
async function checkServerLogs() {
    try {
        const logFile = path.join(__dirname, '.pm2/logs/video-downloader-out.log');
        if (fs.existsSync(logFile)) {
            const { stdout } = await execAsync(`tail -50 ${logFile} | grep -i "error\\|failed" | wc -l`);
            const errorCount = parseInt(stdout.trim());

            if (errorCount > 10) {
                log(`⚠️ High error rate detected in logs (${errorCount} errors in last 50 lines)`, 'WARN');
                return false;
            }
        }
        return true;
    } catch (e) {
        log(`Failed to check logs: ${e.message}`, 'WARN');
        return true; // Don't fail if we can't check logs
    }
}

/**
 * Main health check routine
 */
async function runHealthCheck() {
    log('═══════════════════════════════════════════', 'INFO');
    log('🚀 Starting health check cycle', 'INFO');
    log('═══════════════════════════════════════════', 'INFO');

    try {
        // Step 1: Check server is running
        const serverRunning = await checkServerHealth();
        if (!serverRunning) {
            log('⚠️ Server is not responding! Restarting...', 'WARN');
            await restartServer();
        }

        // Step 2: Check yt-dlp version (every 12 hours)
        const lastYtDlpCheck = fs.existsSync(path.join(__dirname, '.ytdlp-last-check'))
            ? fs.statSync(path.join(__dirname, '.ytdlp-last-check')).mtime
            : 0;
        const timeSinceCheck = Date.now() - lastYtDlpCheck;

        if (timeSinceCheck > CONFIG.YTDLP_CHECK_INTERVAL * 60 * 60 * 1000) {
            const ytdlpUpdated = await checkAndUpdateYtDlp();
            fs.writeFileSync(path.join(__dirname, '.ytdlp-last-check'), '');

            if (ytdlpUpdated) {
                log('⏸️ Restarting server after yt-dlp update...', 'INFO');
                await restartServer();
            }
        }

        // Step 3: Test platforms
        const platformResults = await testAllPlatforms();
        const failedTests = Object.values(platformResults).filter(r => !r).length;

        if (failedTests >= CONFIG.RESTART_THRESHOLD) {
            log(`🚨 Critical: ${failedTests} platform tests failed! Restarting server...`, 'ERROR');
            await restartServer();
            // Re-test after restart
            await testAllPlatforms();
        }

        // Step 4: Check server logs
        const logsHealthy = await checkServerLogs();
        if (!logsHealthy) {
            log('⚠️ Server logs show high error rate', 'WARN');
        }

        log('✅ Health check completed successfully', 'INFO');
        log('═══════════════════════════════════════════', 'INFO');

    } catch (e) {
        log(`❌ Health check failed with error: ${e.message}`, 'ERROR');
        log('═══════════════════════════════════════════', 'INFO');
    }
}

/**
 * Start the health check scheduler
 */
function startScheduler() {
    log('🎯 Health Check Scheduler Started', 'INFO');
    log(`⏱️ Running health checks every ${CONFIG.CHECK_INTERVAL / 60000} minutes`, 'INFO');

    // Run immediately
    runHealthCheck();

    // Schedule recurring checks
    setInterval(runHealthCheck, CONFIG.CHECK_INTERVAL);

    // Graceful shutdown
    process.on('SIGTERM', () => {
        log('🛑 Received SIGTERM - shutting down gracefully', 'INFO');
        process.exit(0);
    });

    process.on('SIGINT', () => {
        log('🛑 Received SIGINT - shutting down gracefully', 'INFO');
        process.exit(0);
    });
}

// Start the scheduler
startScheduler();
