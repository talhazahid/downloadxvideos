/**
 * AI-Powered Platform Monitor & Self-Healing System
 * Tests all platforms every 6 hours, detects issues, and auto-fixes common problems
 */

const axios = require('axios');
const fs = require('fs').promises;
const path = require('path');
const { exec } = require('child_process');
const util = require('util');
const execAsync = util.promisify(exec);

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';
const LOG_FILE = path.join(__dirname, 'platform-monitor.log');
const RESULTS_FILE = path.join(__dirname, 'platform-test-results.json');
const REQUEST_HEADERS = { 'X-Skip-Discord': '1' };

// Test URLs for each platform (update these periodically)
const PLATFORM_TESTS = {
    tiktok: {
        name: 'TikTok',
        urls: [
            'https://www.tiktok.com/@abubakr54762/video/7596687842131102998',
            'https://vt.tiktok.com/ZSjqCmNwH/'
        ],
        expectedFormats: ['HD', 'Best Available', 'Medium', 'Low']
    },
    instagram: {
        name: 'Instagram',
        urls: [
            'https://www.instagram.com/reel/C_abc123/',
            'https://www.instagram.com/p/C_xyz789/'
        ],
        expectedFormats: ['HD', 'Best Available']
    },
    facebook: {
        name: 'Facebook',
        urls: [
            'https://www.facebook.com/watch/?v=123456789'
        ],
        expectedFormats: ['HD Video', 'SD Video', 'Best Available']
    },
    twitter: {
        name: 'Twitter/X',
        urls: [
            'https://twitter.com/user/status/1234567890'
        ],
        expectedFormats: ['HD', 'Medium', 'Low']
    },
    linkedin: {
        name: 'LinkedIn',
        urls: [
            'https://www.linkedin.com/posts/user_activity-123456789'
        ],
        expectedFormats: ['Best Available']
    },
    dailymotion: {
        name: 'Dailymotion',
        urls: [
            'https://www.dailymotion.com/video/x8abc123'
        ],
        expectedFormats: ['HD', 'Best Available']
    },
    twitch: {
        name: 'Twitch',
        urls: [
            'https://www.twitch.tv/videos/1234567890'
        ],
        expectedFormats: ['Best Available']
    },
    bilibili: {
        name: 'Bilibili',
        urls: [
            'https://www.bilibili.com/video/BV1abc123def'
        ],
        expectedFormats: ['HD', 'Best Available']
    }
};

// Common issues and their fixes
const ISSUE_PATTERNS = {
    'Invalid quality parameter': {
        file: 'server.js',
        pattern: /if \(quality && !.*\.includes\(quality\)/,
        fix: 'quality_validation_fix',
        description: 'Quality parameter validation too strict'
    },
    'Invalid format ID': {
        file: 'server.js',
        pattern: /if \(format_id && .*\.test\(format_id\)\)/,
        fix: 'format_id_validation_fix',
        description: 'Format ID validation too strict'
    },
    'Unable to extract': {
        platform: 'generic',
        fix: 'ytdlp_update',
        description: 'yt-dlp needs updating or fallback API needed'
    },
    'direct_url': {
        file: 'server.js',
        fix: 'direct_url_mapping',
        description: 'Platform API returns url instead of direct_url'
    }
};

class PlatformMonitor {
    constructor() {
        this.results = {};
        this.issues = [];
        this.fixes = [];
    }

    async log(message, level = 'info') {
        const timestamp = new Date().toISOString();
        const logMessage = `[${timestamp}] [${level.toUpperCase()}] ${message}\n`;
        console.log(logMessage.trim());
        await fs.appendFile(LOG_FILE, logMessage);
    }

    async testPlatform(platformKey, platformConfig) {
        await this.log(`Testing ${platformConfig.name}...`);
        const results = {
            platform: platformConfig.name,
            success: 0,
            failed: 0,
            errors: [],
            warnings: []
        };

        for (const url of platformConfig.urls) {
            try {
                // Test video info endpoint
                await this.log(`  Testing URL: ${url}`);
                const infoResponse = await axios.post(`${BASE_URL}/api/video/info`,
                    { url },
                    { timeout: 60000, headers: REQUEST_HEADERS }
                );

                if (!infoResponse.data || !infoResponse.data.formats) {
                    results.failed++;
                    results.errors.push({
                        url,
                        error: 'No formats returned',
                        type: 'no_formats'
                    });
                    continue;
                }

                // Test download endpoint with each format
                for (const format of infoResponse.data.formats.slice(0, 2)) {
                    try {
                        const downloadResponse = await axios.post(`${BASE_URL}/api/video/download`,
                            {
                                url,
                                quality: format.quality,
                                format_id: format.format_id,
                                async: true
                            },
                            { timeout: 30000, headers: REQUEST_HEADERS }
                        );

                        if (downloadResponse.data.success) {
                            results.success++;
                            await this.log(`    ✓ Download successful: ${format.quality}`);
                        } else {
                            results.failed++;
                            results.errors.push({
                                url,
                                quality: format.quality,
                                error: downloadResponse.data.error || 'Unknown error',
                                type: 'download_failed'
                            });
                        }
                    } catch (downloadError) {
                        results.failed++;
                        const errorMsg = downloadError.response?.data?.error || downloadError.message;
                        results.errors.push({
                            url,
                            quality: format.quality,
                            error: errorMsg,
                            type: this.classifyError(errorMsg)
                        });
                        await this.log(`    ✗ Download failed: ${errorMsg}`, 'error');
                    }
                }

            } catch (error) {
                results.failed++;
                const errorMsg = error.response?.data?.error || error.message;
                results.errors.push({
                    url,
                    error: errorMsg,
                    type: this.classifyError(errorMsg)
                });
                await this.log(`  ✗ Error: ${errorMsg}`, 'error');
            }
        }

        return results;
    }

    classifyError(errorMessage) {
        if (errorMessage.includes('Invalid quality parameter')) return 'quality_validation';
        if (errorMessage.includes('Invalid format ID')) return 'format_validation';
        if (errorMessage.includes('Unable to extract')) return 'extraction_failed';
        if (errorMessage.includes('403') || errorMessage.includes('Forbidden')) return 'url_expired';
        if (errorMessage.includes('timeout')) return 'timeout';
        return 'unknown';
    }

    async analyzeIssues() {
        await this.log('\n=== Analyzing Issues ===');
        const issueTypes = {};

        for (const [platform, result] of Object.entries(this.results)) {
            for (const error of result.errors) {
                const type = error.type;
                if (!issueTypes[type]) {
                    issueTypes[type] = {
                        count: 0,
                        platforms: [],
                        examples: []
                    };
                }
                issueTypes[type].count++;
                if (!issueTypes[type].platforms.includes(platform)) {
                    issueTypes[type].platforms.push(platform);
                }
                if (issueTypes[type].examples.length < 3) {
                    issueTypes[type].examples.push(error.error);
                }
            }
        }

        this.issues = issueTypes;
        return issueTypes;
    }

    async generateFixes() {
        await this.log('\n=== Generating Fixes ===');

        for (const [issueType, issueData] of Object.entries(this.issues)) {
            await this.log(`Issue: ${issueType} (${issueData.count} occurrences across ${issueData.platforms.length} platforms)`);

            switch (issueType) {
                case 'quality_validation':
                    this.fixes.push({
                        type: 'quality_validation_fix',
                        file: 'server.js',
                        description: 'Relax quality parameter validation',
                        code: this.getQualityValidationFix(),
                        priority: 'high'
                    });
                    break;

                case 'format_validation':
                    this.fixes.push({
                        type: 'format_validation_fix',
                        file: 'server.js',
                        description: 'Relax format_id parameter validation',
                        code: this.getFormatValidationFix(),
                        priority: 'high'
                    });
                    break;

                case 'extraction_failed':
                    this.fixes.push({
                        type: 'ytdlp_update',
                        description: 'Update yt-dlp to latest version',
                        command: 'yt-dlp -U',
                        priority: 'medium'
                    });
                    break;

                case 'url_expired':
                    this.fixes.push({
                        type: 'url_expiry_handling',
                        description: 'URL expiration is normal for some platforms',
                        priority: 'low',
                        note: 'This is expected behavior for platforms with time-limited URLs'
                    });
                    break;
            }
        }

        return this.fixes;
    }

    getQualityValidationFix() {
        return {
            search: /if \(quality && !.*\.includes\(quality\).*\) \{\s*return res\.status\(400\)\.json\(\{ error: 'Invalid quality parameter' \}\);\s*\}/,
            replace: `if (quality && (typeof quality !== 'string' || quality.length > 100 || !/^[a-zA-Z0-9\\s()._-]+$/.test(quality))) {
            return res.status(400).json({ error: 'Invalid quality parameter' });
        }`
        };
    }

    getFormatValidationFix() {
        return {
            search: /if \(format_id && \(typeof format_id !== 'string' \|\| format_id\.length > 50 \|\| !\/\^[a-zA-Z0-9\._-]\+\$\/\.test\(format_id\)\)\) \{/,
            replace: `if (format_id && (typeof format_id !== 'string' || format_id.length > 100 || !/^[a-zA-Z0-9._-]+$/.test(format_id))) {`
        };
    }

    async applyFixes(autoFix = false) {
        if (!autoFix) {
            await this.log('\n=== Fixes Available (not applied, autoFix=false) ===');
            for (const fix of this.fixes) {
                await this.log(`- [${fix.priority}] ${fix.description}`);
                if (fix.note) await this.log(`  Note: ${fix.note}`);
            }
            return { applied: false, fixes: this.fixes };
        }

        await this.log('\n=== Applying Fixes ===');
        const applied = [];

        for (const fix of this.fixes) {
            if (fix.priority === 'low') {
                await this.log(`Skipping low-priority fix: ${fix.description}`);
                continue;
            }

            try {
                if (fix.command) {
                    await this.log(`Executing: ${fix.command}`);
                    const { stdout, stderr } = await execAsync(fix.command);
                    await this.log(`Output: ${stdout}`);
                    applied.push(fix);
                } else if (fix.file && fix.code) {
                    await this.log(`Applying code fix to ${fix.file}...`);
                    // Backup first
                    const backupFile = `${fix.file}.backup.${Date.now()}`;
                    await fs.copyFile(fix.file, backupFile);
                    await this.log(`Created backup: ${backupFile}`);

                    // Read, modify, write
                    let content = await fs.readFile(fix.file, 'utf8');
                    if (fix.code.search && fix.code.replace) {
                        content = content.replace(fix.code.search, fix.code.replace);
                        await fs.writeFile(fix.file, content);
                        await this.log(`Applied fix to ${fix.file}`);
                        applied.push(fix);
                    }
                }
            } catch (error) {
                await this.log(`Failed to apply fix: ${error.message}`, 'error');
            }
        }

        return { applied: true, count: applied.length, fixes: applied };
    }

    async runFullTest(autoFix = false) {
        await this.log('=== Platform Monitor Starting ===');
        await this.log(`Base URL: ${BASE_URL}`);
        await this.log(`Auto-fix enabled: ${autoFix}`);

        // Test all platforms
        for (const [key, config] of Object.entries(PLATFORM_TESTS)) {
            this.results[key] = await this.testPlatform(key, config);
        }

        // Analyze issues
        await this.analyzeIssues();

        // Generate fixes
        await this.generateFixes();

        // Apply fixes if enabled
        const fixResults = await this.applyFixes(autoFix);

        // Save results
        const summary = {
            timestamp: new Date().toISOString(),
            results: this.results,
            issues: this.issues,
            fixes: this.fixes,
            fixResults
        };

        await fs.writeFile(RESULTS_FILE, JSON.stringify(summary, null, 2));
        await this.log('\n=== Test Summary ===');

        let totalSuccess = 0;
        let totalFailed = 0;
        for (const result of Object.values(this.results)) {
            totalSuccess += result.success;
            totalFailed += result.failed;
            await this.log(`${result.platform}: ${result.success} passed, ${result.failed} failed`);
        }

        await this.log(`\nTotal: ${totalSuccess} passed, ${totalFailed} failed`);
        await this.log(`Results saved to: ${RESULTS_FILE}`);

        if (fixResults.applied) {
            await this.log(`\n✓ Applied ${fixResults.count} fixes automatically`);
        }

        return summary;
    }
}

// CLI usage
if (require.main === module) {
    const autoFix = process.argv.includes('--auto-fix');
    const monitor = new PlatformMonitor();

    monitor.runFullTest(autoFix)
        .then(summary => {
            console.log('\nDone!');
            process.exit(summary.fixResults?.count > 0 ? 2 : 0);
        })
        .catch(error => {
            console.error('Fatal error:', error);
            process.exit(1);
        });
}

module.exports = PlatformMonitor;
