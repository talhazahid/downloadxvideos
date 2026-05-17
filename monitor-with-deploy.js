/**
 * Enhanced Platform Monitor with Auto-Deploy
 * Tests platforms, applies fixes, and deploys to VPS automatically
 */

const PlatformMonitor = require('./platform-monitor');
const { deployToVPS, notifyIssues } = require('./auto-deploy');
const fs = require('fs').promises;

class EnhancedMonitor extends PlatformMonitor {
    async runFullTestWithDeploy(options = {}) {
        const {
            autoFix = false,
            autoDeploy = false,
            notify = true
        } = options;

        // Run tests and fixes
        const summary = await this.runFullTest(autoFix);

        // Deploy if fixes were applied
        if (autoFix && autoDeploy && summary.fixResults?.count > 0) {
            await this.log('\n=== Deploying Fixes to VPS ===');

            const deployResult = await deployToVPS();

            if (deployResult.success) {
                await this.log('✓ Deployment successful!');
                summary.deployment = {
                    status: 'success',
                    timestamp: new Date().toISOString()
                };

                // Re-test after deployment to verify fixes
                await this.log('\n=== Re-testing After Deployment ===');
                const retestResults = await this.runVerificationTests();
                summary.verificationTests = retestResults;
            } else {
                await this.log('✗ Deployment failed!');
                summary.deployment = {
                    status: 'failed',
                    error: deployResult.error,
                    timestamp: new Date().toISOString()
                };
            }
        }

        // Send notifications
        if (notify) {
            await notifyIssues(summary);
        }

        // Save enhanced results
        await fs.writeFile(
            'platform-test-results.json',
            JSON.stringify(summary, null, 2)
        );

        return summary;
    }

    async runVerificationTests() {
        await this.log('Running verification tests on deployed system...');
        const results = {};

        // Test a few critical endpoints
        for (const [key, config] of Object.entries(this.results)) {
            if (config.failed > 0 && config.errors.length > 0) {
                // Retest the platform that had issues
                const firstUrl = config.errors[0].url;
                try {
                    const axios = require('axios');
                    const response = await axios.post('http://YOUR_SERVER_IP:3000/api/video/info',
                        { url: firstUrl },
                        { timeout: 30000 }
                    );

                    results[key] = {
                        status: 'pass',
                        message: 'Platform working after fix'
                    };
                    await this.log(`  ✓ ${config.platform} verification passed`);
                } catch (error) {
                    results[key] = {
                        status: 'fail',
                        message: error.response?.data?.error || error.message
                    };
                    await this.log(`  ✗ ${config.platform} verification failed`, 'error');
                }
            }
        }

        return results;
    }
}

// CLI usage
if (require.main === module) {
    const args = process.argv.slice(2);
    const options = {
        autoFix: args.includes('--auto-fix'),
        autoDeploy: args.includes('--auto-deploy'),
        notify: !args.includes('--no-notify')
    };

    console.log('Enhanced Platform Monitor');
    console.log('Options:', options);
    console.log('');

    const monitor = new EnhancedMonitor();

    monitor.runFullTestWithDeploy(options)
        .then(summary => {
            console.log('\n=== Final Summary ===');
            console.log(`Tests completed: ${Object.keys(summary.results).length} platforms`);
            console.log(`Fixes applied: ${summary.fixResults?.count || 0}`);
            if (summary.deployment) {
                console.log(`Deployment: ${summary.deployment.status}`);
            }
            console.log('\nResults saved to: platform-test-results.json');
            process.exit(0);
        })
        .catch(error => {
            console.error('Fatal error:', error);
            process.exit(1);
        });
}

module.exports = EnhancedMonitor;
