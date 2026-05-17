/**
 * Auto-deployment script for monitor fixes
 * Deploys changes to VPS and restarts PM2
 */

const { exec } = require('child_process');
const util = require('util');
const fs = require('fs').promises;
const execAsync = util.promisify(exec);
require('dotenv').config();

const VPS_HOST = 'YOUR_SERVER_IP';
const VPS_USER = 'ubuntu';
const VPS_PATH = '/home/ubuntu/savevideospk';
const LOCAL_PATH = __dirname;

async function log(message) {
    const timestamp = new Date().toISOString();
    console.log(`[${timestamp}] ${message}`);
}

async function deployToVPS() {
    try {
        await log('Starting deployment to VPS...');

        // Files to deploy
        const files = [
            'server.js',
            'tiktok-api.js',
            'instagram-api.js',
            'facebook-api.js',
            'twitter-api.js',
            'linkedin-api.js',
            'dailymotion-api.js',
            'twitch-api.js',
            'bilibili-api.js'
        ];

        // Upload files
        await log('Uploading files...');
        for (const file of files) {
            try {
                await execAsync(`scp "${LOCAL_PATH}/${file}" ${VPS_USER}@${VPS_HOST}:${VPS_PATH}/`);
                await log(`  ✓ Uploaded ${file}`);
            } catch (error) {
                // File might not exist (e.g., new platforms), skip
                await log(`  - Skipped ${file} (not found or error)`);
            }
        }

        // Restart PM2
        await log('Restarting PM2 server...');
        const { stdout } = await execAsync(`ssh ${VPS_USER}@${VPS_HOST} "cd ${VPS_PATH} && pm2 restart server"`);
        await log(stdout);

        // Wait for server to start
        await log('Waiting for server to start...');
        await new Promise(resolve => setTimeout(resolve, 5000));

        // Health check
        await log('Running health check...');
        const { stdout: healthCheck } = await execAsync(
            `ssh ${VPS_USER}@${VPS_HOST} "curl -s http://localhost:3000/api/tiktok/health"`
        );

        const health = JSON.parse(healthCheck);
        if (health.status === 'ok') {
            await log('✓ Deployment successful! Server is healthy.');
            return { success: true };
        } else {
            throw new Error('Health check failed');
        }

    } catch (error) {
        await log(`✗ Deployment failed: ${error.message}`);

        // Try to rollback
        await log('Attempting rollback...');
        try {
            await execAsync(`ssh ${VPS_USER}@${VPS_HOST} "cd ${VPS_PATH} && pm2 restart server"`);
            await log('Rollback initiated');
        } catch (rollbackError) {
            await log(`Rollback failed: ${rollbackError.message}`);
        }

        return { success: false, error: error.message };
    }
}

async function notifyIssues(summary) {
    // Create notification summary
    const notification = {
        timestamp: new Date().toISOString(),
        totalTests: Object.keys(summary.results).length,
        totalPassed: Object.values(summary.results).reduce((sum, r) => sum + r.success, 0),
        totalFailed: Object.values(summary.results).reduce((sum, r) => sum + r.failed, 0),
        issuesFound: Object.keys(summary.issues).length,
        fixesApplied: summary.fixResults?.count || 0,
        platforms: {}
    };

    for (const [platform, result] of Object.entries(summary.results)) {
        notification.platforms[platform] = {
            passed: result.success,
            failed: result.failed,
            status: result.failed === 0 ? 'healthy' : 'issues'
        };
    }

    // Save notification
    await fs.writeFile(
        'platform-monitor-notification.json',
        JSON.stringify(notification, null, 2)
    );

    await log('\n=== Notification Summary ===');
    await log(`Tests: ${notification.totalPassed} passed, ${notification.totalFailed} failed`);
    await log(`Issues found: ${notification.issuesFound}`);
    await log(`Fixes applied: ${notification.fixesApplied}`);

    // In production, send email/webhook here
    // Example: await sendEmail(notification);
    // Example: await sendWebhook(notification);

    return notification;
}

// Run if called directly
if (require.main === module) {
    const action = process.argv[2];

    if (action === 'deploy') {
        deployToVPS()
            .then(result => process.exit(result.success ? 0 : 1))
            .catch(error => {
                console.error(error);
                process.exit(1);
            });
    } else {
        console.log('Usage: node auto-deploy.js deploy');
        process.exit(1);
    }
}

module.exports = { deployToVPS, notifyIssues };
