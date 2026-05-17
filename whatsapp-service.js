const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode');
const express = require('express');
const path = require('path');

class WhatsAppService {
    constructor() {
        this.client = null;
        this.isReady = false;
        this.qrCode = null;
        this.webServer = null;
        this.webServerPort = process.env.WHATSAPP_QR_PORT || 8080;
    }

    /**
     * Initialize WhatsApp client and start web server for QR
     */
    async initialize() {
        return new Promise((resolve, reject) => {
            console.log('🔄 Initializing WhatsApp client...');

            // Create WhatsApp client with local auth
            this.client = new Client({
                authStrategy: new LocalAuth({
                    dataPath: path.join(__dirname, '.wwebjs_auth')
                }),
                puppeteer: {
                    headless: true,
                    args: [
                        '--no-sandbox',
                        '--disable-setuid-sandbox',
                        '--disable-dev-shm-usage',
                        '--disable-accelerated-2d-canvas',
                        '--no-first-run',
                        '--no-zygote',
                        '--disable-gpu'
                    ]
                }
            });

            // QR Code received - start web server
            this.client.on('qr', async (qr) => {
                console.log('📱 QR Code received!');

                // Generate QR code image
                this.qrCode = await qrcode.toDataURL(qr);

                // Also save to file for direct access
                const fs = require('fs');
                const qrImagePath = path.join(__dirname, 'whatsapp-qr.png');
                const qrBuffer = Buffer.from(this.qrCode.split(',')[1], 'base64');
                fs.writeFileSync(qrImagePath, qrBuffer);

                const domain = process.env.DOMAIN || 'http://localhost:3000';

                console.log(`\n${'='.repeat(60)}`);
                console.log('🌐 QR CODE READY!');
                console.log(`${'='.repeat(60)}`);
                console.log(`Open this URL in your browser:`);
                console.log(`\n   👉 ${domain}/whatsapp-qr.png\n`);
                console.log(`Then scan with WhatsApp on your phone:`);
                console.log(`   1. Open WhatsApp`);
                console.log(`   2. Go to Settings > Linked Devices`);
                console.log(`   3. Tap "Link a Device"`);
                console.log(`   4. Scan the QR code\n`);
                console.log(`${'='.repeat(60)}\n`);
            });

            // Authenticated successfully
            this.client.on('authenticated', () => {
                console.log('✅ WhatsApp authenticated!');
                this.qrCode = null; // Clear QR code
            });

            // Client is ready
            this.client.on('ready', () => {
                console.log('✅ WhatsApp client is ready!');
                this.isReady = true;
                this.qrCode = null; // Clear QR code
                resolve();
            });

            // Authentication failure
            this.client.on('auth_failure', (msg) => {
                console.error('❌ Authentication failed:', msg);
                reject(new Error('WhatsApp authentication failed'));
            });

            // Disconnected
            this.client.on('disconnected', (reason) => {
                console.log('⚠️  WhatsApp disconnected:', reason);
                this.isReady = false;
            });

            // Initialize client
            this.client.initialize().catch(reject);

            // Timeout after 5 minutes
            setTimeout(() => {
                if (!this.isReady) {
                    reject(new Error('WhatsApp initialization timeout'));
                }
            }, 300000);
        });
    }

    /**
     * Start web server to display QR code
     * Note: This is now integrated into main server.js
     */
    startWebServer() {
        // QR code is now served via main Express server
        // No separate server needed
    }

    /**
     * Get QR code data URL
     */
    getQRCode() {
        return this.qrCode;
    }

    /**
     * Get ready status
     */
    getStatus() {
        return {
            ready: this.isReady,
            hasQR: !!this.qrCode
        };
    }

    /**
     * Send WhatsApp message
     */
    async sendMessage(phoneNumber, message) {
        if (!this.isReady) {
            throw new Error('WhatsApp client is not ready');
        }

        try {
            // Format phone number (remove + and spaces)
            const formattedNumber = phoneNumber.replace(/[^0-9]/g, '');
            const chatId = `${formattedNumber}@c.us`;

            await this.client.sendMessage(chatId, message);
            console.log(`✅ WhatsApp message sent to ${phoneNumber}`);
            return true;

        } catch (error) {
            console.error('❌ Failed to send WhatsApp message:', error.message);
            throw error;
        }
    }

    /**
     * Disconnect client
     */
    async disconnect() {
        if (this.client) {
            await this.client.destroy();
            this.isReady = false;
            this.qrCode = null;
            console.log('✅ WhatsApp client disconnected');
        }
    }
}

// Export singleton instance
module.exports = new WhatsAppService();
