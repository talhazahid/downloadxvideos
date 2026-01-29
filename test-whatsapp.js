#!/usr/bin/env node

/**
 * Test WhatsApp Service
 * Quick script to test sending a WhatsApp message
 */

require('dotenv').config();
const whatsappService = require('./whatsapp-service');

async function testWhatsApp() {
    console.log('🧪 Testing WhatsApp Service...\n');

    const phoneNumber = process.env.WHATSAPP_PHONE;
    if (!phoneNumber) {
        console.error('❌ WHATSAPP_PHONE not configured in .env');
        process.exit(1);
    }

    try {
        // Initialize
        console.log('🔄 Initializing WhatsApp...');
        await whatsappService.initialize();

        // Send test message
        console.log('📤 Sending test message...');
        const message = `🧪 *Test Message*\n\nThis is a test from SaveVideosPK monitoring system.\n\n⏰ ${new Date().toLocaleString()}`;

        await whatsappService.sendMessage(phoneNumber, message);
        console.log('✅ Test message sent successfully!');

        // Disconnect
        await whatsappService.disconnect();
        console.log('✅ Test complete\n');
        process.exit(0);

    } catch (error) {
        console.error('❌ Test failed:', error.message);
        await whatsappService.disconnect();
        process.exit(1);
    }
}

// Handle Ctrl+C
process.on('SIGINT', async () => {
    console.log('\n⚠️  Test interrupted');
    await whatsappService.disconnect();
    process.exit(0);
});

testWhatsApp();
