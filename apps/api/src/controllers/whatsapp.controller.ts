import crypto from 'node:crypto';
import { Request, Response, NextFunction } from 'express';
import { WhatsAppParserService } from '../services/whatsapp-parser.service.js';
import { AuthService } from '../services/auth.service.js';
import { WhatsAppLinkService } from '../services/whatsapp-link.service.js';
import { normalizePhoneNumber } from '../repositories/user.repository.js';

import { getDb, transaction } from '../database/db.js';
import { WhatsAppReplyOutbox } from '../services/whatsapp-reply-outbox.service.js';
import { resolveBusinessPhoneId } from '../services/whatsapp-delivery-policy.js';

export class WhatsAppController {
  static configuredPhoneId(): string | null {
    return process.env.META_PHONE_ID || process.env.META_PHONE_NUMBER_ID || process.env.META_WA_PHONE_NUMBER_ID || process.env.WHATSAPP_PHONE_NUMBER_ID || process.env.PHONE_NUMBER_ID || null;
  }

  static async drainReplies(): Promise<void> {
    await WhatsAppReplyOutbox.drain((recipient, reply, phoneId) => this.dispatchWhatsAppCloudMessage(recipient, reply, phoneId));
  }

  /**
   * Meta WhatsApp Cloud API Webhook Verification Handshake (GET)
   */
  static verifyWebhook(req: Request, res: Response): void {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];

    const expectedToken =
      process.env.WHATSAPP_VERIFY_TOKEN ||
      process.env.META_VERIFY_TOKEN ||
      process.env.META_WA_VERIFY_TOKEN;

    if (!expectedToken) {
      res.status(503).json({ error: 'WhatsApp webhook verification is not configured.' });
      return;
    }

    if (mode === 'subscribe' && token === expectedToken) {
      console.log('✅ Meta WhatsApp webhook verified successfully.');
      res.status(200).send(challenge);
      return;
    }

    res.status(403).json({ error: 'Forbidden. Verification token mismatch.' });
  }

  /**
   * Meta WhatsApp Cloud API Incoming Message Handler (POST)
   */
  static async handleWebhookMessage(req: Request, res: Response): Promise<void> {
    try {
      const appSecret = process.env.META_APP_SECRET || process.env.WHATSAPP_APP_SECRET;
      const signature = req.headers['x-hub-signature-256'] as string | undefined;

      if (!appSecret && process.env.NODE_ENV === 'production') {
        res.status(503).json({ error: 'WhatsApp webhook signature verification is not configured.' });
        return;
      }

      if (appSecret) {
        const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
        const signatureMatch = signature?.match(/^sha256=([a-f0-9]{64})$/i);
        if (!rawBody || !signatureMatch) {
          res.status(401).json({ error: 'Unauthorized: Invalid signature' });
          return;
        }

        const expectedSig = crypto.createHmac('sha256', appSecret).update(rawBody).digest();
        const actualSig = Buffer.from(signatureMatch[1], 'hex');
        if (!crypto.timingSafeEqual(actualSig, expectedSig)) {
          res.status(401).json({ error: 'Unauthorized: Invalid signature' });
          return;
        }
      }

      const body = req.body;

      let processed = 0;
      for (const entry of body.entry ?? []) {
        for (const change of entry.changes ?? []) {
          const incomingPhoneId = change.value?.metadata?.phone_number_id;
          const phoneId = resolveBusinessPhoneId(incomingPhoneId, WhatsAppController.configuredPhoneId(), process.env.META_WA_ALLOWED_PHONE_NUMBER_IDS || '');
          if (!phoneId) {
            // Preserve signed sandbox/test processing without credentials only in test mode.
            if (process.env.NODE_ENV !== 'test') {
              console.warn('Ignoring WhatsApp event for unconfigured business phone ID');
              continue;
            }
          }
          for (const status of change.value?.statuses ?? []) {
            if (typeof status.id === 'string' && typeof status.status === 'string') await WhatsAppReplyOutbox.recordStatus(status.id, status.status);
          }
          for (const msg of change.value?.messages ?? []) {
            const messageText = msg.text?.body;
            if (!msg.from || !msg.id || typeof messageText !== 'string' || messageText.length > 2000) continue;
            const result = await transaction(async () => {
              const receipt = await getDb().execute(
                'INSERT INTO whatsapp_processed_messages (id) VALUES (?) ON CONFLICT (id) DO NOTHING',
                [msg.id]
              );
              if (!receipt.changes) return null;
              const parsed = await WhatsAppParserService.processIncomingMessage(msg.from, messageText);
              if (phoneId) await WhatsAppReplyOutbox.enqueue(msg.id, msg.from, phoneId, parsed.replyMessage);
              return parsed;
            });
            if (result) processed++;
          }
        }
      }
      res.status(200).json({ status: processed ? 'PROCESSED' : 'ACKNOWLEDGED' });
      // The transaction and reply are already durable; sending must not delay acknowledgement.
      if (process.env.NODE_ENV !== 'test') void WhatsAppController.drainReplies().catch(() => console.error('WhatsApp reply outbox drain failed'));
    } catch (err: any) {
      console.error('❌ Error handling WhatsApp webhook message:', err);
      res.status(500).json({ error: 'Internal server error processing WhatsApp webhook' });
    }
  }

  /**
   * Link user's WhatsApp phone number to their Artha account.
   */
  static async linkPhone(req: Request, res: Response): Promise<void> {
    const userId = req.userId;
    const { phone_number } = req.body;

    if (!phone_number || typeof phone_number !== 'string') {
      res.status(400).json({ success: false, error: { message: 'phone_number is required and must be a string.' } });
      return;
    }

    try {
      const challenge = await WhatsAppLinkService.startChallenge(userId, phone_number);
      res.set('Cache-Control', 'no-store');
      res.status(202).json({
        success: true,
        data: {
          message: `Send LINK ${challenge.verification_code} to your Artha WhatsApp bot from this number within 10 minutes to finish linking.`,
          ...challenge,
        },
      });
    } catch (err: any) {
      res.status(err.statusCode || 400).json({
        success: false,
        error: {
          message: err.message,
          code: err.code || 'PHONE_LINK_ERROR',
        },
      });
    }
  }

  /**
   * In-App Interactive WhatsApp Simulator Endpoint.
   * Runs a simulator message only for the authenticated user's verified linked number.
   */
  static async simulateMessage(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.userId;
      const { message } = req.body;

      if (!message || typeof message !== 'string') {
        res.status(400).json({ success: false, error: { message: 'message is required.' } });
        return;
      }

      const user = await AuthService.getMe(userId);
      if (!user.phone_number || !user.whatsapp_linked) {
        res.status(409).json({
          success: false,
          error: { code: 'WHATSAPP_NOT_LINKED', message: 'Link and verify your WhatsApp number before using the simulator.' },
        });
        return;
      }

      const senderPhone = normalizePhoneNumber(user.phone_number);
      const result = await WhatsAppParserService.processIncomingMessage(senderPhone, message);
      res.status(200).json({
        success: true,
        data: {
          sender_phone: senderPhone,
          result,
        },
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * Get WhatsApp integration status and developer sandbox guide.
   */
  static async getStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.userId;
      const user = await AuthService.getMe(userId);

    const protocol = req.protocol;
    const host = req.get('host') || 'localhost:3000';
    const webhookUrl = `${protocol}://${host}/api/v1/webhooks/whatsapp`;
    const isCustomToken = Boolean(
      process.env.WHATSAPP_VERIFY_TOKEN ||
      process.env.META_VERIFY_TOKEN ||
      process.env.META_WA_VERIFY_TOKEN
    );
    const verifyTokenDisplay = isCustomToken ? '•••••••• (configured in environment)' : null;

    const hasToken = Boolean(
      process.env.META_API_TOKEN ||
      process.env.META_WA_ACCESS_TOKEN ||
      process.env.META_ACCESS_TOKEN ||
      process.env.META_TOKEN ||
      process.env.WHATSAPP_CLOUD_API_TOKEN ||
      process.env.WHATSAPP_ACCESS_TOKEN ||
      process.env.WHATSAPP_API_TOKEN
    );

    let integrationStatus: 'READY' | 'NUMBER_NOT_LINKED' | 'CREDENTIALS_MISSING' = 'NUMBER_NOT_LINKED';
    if (!user.whatsapp_linked) {
      integrationStatus = 'NUMBER_NOT_LINKED';
    } else if (!hasToken) {
      integrationStatus = 'CREDENTIALS_MISSING';
    } else {
      integrationStatus = 'READY';
    }

    res.status(200).json({
      success: true,
      data: {
        phone_number: user.phone_number || null,
        bot_phone: /^[1-9]\d{7,14}$/.test(process.env.META_WA_DISPLAY_NUMBER || '') ? process.env.META_WA_DISPLAY_NUMBER : null,
        whatsapp_linked: Boolean(user.whatsapp_linked),
        has_api_credentials: hasToken,
        integration_status: integrationStatus,
        webhook_url: webhookUrl,
        verify_token: verifyTokenDisplay,
        sandbox_instructions: {
          steps: [
            'Go to developers.facebook.com and select your App > WhatsApp > API Setup',
            'Copy the free Test Phone Number provided by Meta (No SIM purchase needed)',
            'In Webhook Configuration, paste the Webhook URL and Verify Token shown above',
            'Send your first test message to the Meta sandbox number or use our in-app Simulator!',
          ],
        },
      },
    });
    } catch (err) {
      next(err);
    }
  }

  /**
   * Diagnostic test endpoint to verify Meta API token, phone ID, and connectivity.
   */
  static async testConnection(_req: Request, res: Response): Promise<void> {
    const token =
      process.env.META_API_TOKEN ||
      process.env.META_WA_ACCESS_TOKEN ||
      process.env.META_ACCESS_TOKEN ||
      process.env.META_TOKEN ||
      process.env.WHATSAPP_CLOUD_API_TOKEN ||
      process.env.WHATSAPP_ACCESS_TOKEN ||
      process.env.WHATSAPP_API_TOKEN;

    const phoneId =
      process.env.META_PHONE_ID ||
      process.env.META_PHONE_NUMBER_ID ||
      process.env.META_WA_PHONE_NUMBER_ID ||
      process.env.WHATSAPP_PHONE_NUMBER_ID ||
      process.env.PHONE_NUMBER_ID ||
      null;

    const verifyTokenConfigured = Boolean(
      process.env.WHATSAPP_VERIFY_TOKEN ||
      process.env.META_VERIFY_TOKEN ||
      process.env.META_WA_VERIFY_TOKEN
    );

    if (!token || !phoneId) {
      res.status(200).json({
        status: 'WARNING',
        message: 'Meta Cloud API credentials are not fully configured in environment variables.',
        tokenConfigured: Boolean(token),
        phoneIdConfigured: Boolean(phoneId),
        verifyTokenConfigured,
      });
      return;
    }

    try {
      const metaRes = await fetch(`https://graph.facebook.com/v21.0/${phoneId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      await metaRes.arrayBuffer();

      const isTokenValid = metaRes.ok;
      res.status(200).json({
        status: isTokenValid ? 'HEALTHY' : 'TOKEN_INVALID',
        tokenConfigured: true,
        phoneId,
        verifyTokenConfigured,
        message: isTokenValid
          ? '✅ Meta Cloud API connection verified and active!'
          : '❌ Meta API rejected the configured credentials.',
      });
    } catch (err: any) {
      res.status(500).json({
        status: 'NETWORK_ERROR',
        message: err.message,
      });
    }
  }

  /**
   * Sends reply back to Meta WhatsApp Business Cloud API if credentials configured.
   */
  static async dispatchWhatsAppCloudMessage(recipientPhone: string, text: string, businessPhoneId?: string): Promise<{
    sent: boolean;
    error?: string;
    metaResponse?: any;
    phoneIdUsed?: string;
    httpStatus?: number;
    metaCode?: number;
    messageId?: string;
  }> {
    const token =
      process.env.META_API_TOKEN ||
      process.env.META_WA_ACCESS_TOKEN ||
      process.env.META_ACCESS_TOKEN ||
      process.env.META_TOKEN ||
      process.env.WHATSAPP_CLOUD_API_TOKEN ||
      process.env.WHATSAPP_ACCESS_TOKEN ||
      process.env.WHATSAPP_API_TOKEN;

    const phoneId = resolveBusinessPhoneId(businessPhoneId, WhatsAppController.configuredPhoneId(), process.env.META_WA_ALLOWED_PHONE_NUMBER_IDS || '');

    if (!token || !phoneId) {
      console.warn('⚠️ Meta Cloud API credentials missing in environment.');
      return { sent: false, error: 'Meta API credentials missing in environment variables.', httpStatus: 401 };
    }

    try {
      const response = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
        method: 'POST',
        signal: AbortSignal.timeout(15_000),
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: recipientPhone,
          type: 'text',
          text: { body: text },
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        const metaCode = typeof data?.error?.code === 'number' ? data.error.code : undefined;
        console.error('Meta Cloud API rejected reply', { httpStatus: response.status, metaCode });
        return { sent: false, error: 'Meta Cloud API rejected reply', httpStatus: response.status, metaCode, phoneIdUsed: phoneId };
      }
      const messageId = data?.messages?.[0]?.id;
      if (typeof messageId !== 'string') return { sent: false, error: 'Meta returned no message ID', httpStatus: 502, phoneIdUsed: phoneId };
      return { sent: true, messageId, phoneIdUsed: phoneId };
    } catch (error: any) {
      console.error('Meta Cloud API dispatch failed (network error)');
      return { sent: false, error: error.message || 'Network error dispatching to Meta API', phoneIdUsed: phoneId };
    }
  }
}
