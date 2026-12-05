import assert from 'node:assert/strict';
import { AuthService } from '../dist/services/auth.service.js';
import { WhatsAppLinkService } from '../dist/services/whatsapp-link.service.js';
import { WhatsAppParserService } from '../dist/services/whatsapp-parser.service.js';
import { seedSystemCategories } from '../dist/database/seed.js';
import { DatabaseService } from '../dist/database/db.js';

// Run each phase in a fresh process against the same disposable database.
if (!process.env.ARTHA_TEST_DATABASE_URL) throw new Error('Disposable test database required');
process.env.DATABASE_URL = process.env.ARTHA_TEST_DATABASE_URL;
process.env.NODE_ENV = 'production';
const phone = '919999992345';
const dto = {email:'restart@example.invalid', password:'Disposable-Test-123', full_name:'Restart Check'};
try {
  if (process.argv[2] === 'create') {
    seedSystemCategories();
    const user = AuthService.register(dto).user;
    const challenge = WhatsAppLinkService.startChallenge(user.id, phone);
    assert.equal(WhatsAppLinkService.confirmFromWhatsApp(phone, challenge.verification_code)?.id, user.id);
  } else {
    const user = AuthService.login(dto).user;
    assert.equal(AuthService.getMe(user.id).whatsapp_linked, 1);
    const result = WhatsAppParserService.processIncomingMessage(phone, 'Spent 450 at Starbucks');
    assert.equal(result.success, true, result.replyMessage);
    assert.ok(result.transaction);
  }
} finally { DatabaseService.resetForTesting(); }
