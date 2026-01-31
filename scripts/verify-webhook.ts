import axios from 'axios';
import crypto from 'crypto';

const SECRET = '68d494e4f8d8df8544265af1356b45557879f5019bb474babec157c45248676a';
const URL = 'http://localhost:3000/webhook/mercadopago';

async function test() {
  const paymentId = '123456789';
  const reqId = 'req-unique-' + Date.now();
  const ts = Date.now().toString();
  
  const data = { 
    action: 'payment.updated', 
    data: { id: paymentId } 
  };
  
  console.log('--- INICIANDO PRUEBAS DE WEBHOOK ---\n');

  // 1. Test INVALID signature
  try {
    console.log('1️⃣  Probando firma INVÁLIDA...');
    await axios.post(URL, data, {
      headers: {
        'x-request-id': reqId,
        'x-signature': `ts=${ts},v1=badhash`
      }
    });
    console.error('❌ FALLÓ: El servidor aceptó una firma inválida (esperaba 401).');
  } catch (e: any) {
    if (e.response?.status === 401) {
      console.log('✅ ÉXITO: El servidor rechazó la firma inválida con 401.');
    } else {
      console.error(`❌ FALLÓ: Status inesperado ${e.response?.status}. Esperaba 401.`);
    }
  }

  // 2. Test VALID signature
  // Template oficial: id:[data.id];request-id:[x-request-id];ts:[ts];
  const manifest = `id:${paymentId};request-id:${reqId};ts:${ts};`;
  const hmac = crypto.createHmac('sha256', SECRET);
  const signature = hmac.update(manifest).digest('hex');
  
  try {
    console.log('\n2️⃣  Probando firma VÁLIDA...');
    console.log(`   Manifest: ${manifest}`);
    console.log(`   Signature: ${signature}`);
    
    await axios.post(URL, data, {
      headers: {
        'x-request-id': reqId,
        'x-signature': `ts=${ts},v1=${signature}`
      }
    });
    console.log('✅ ÉXITO: El servidor aceptó la firma válida con 200.');
    console.log('   (Nota: Revisa los logs del servidor. Debería decir "Payment 123456789 not found" ya que el ID es falso, pero la firma pasó).');
  } catch (e: any) {
    console.error('❌ FALLÓ firma válida:', e.response?.data || e.message);
  }
  
  console.log('\n--- PRUEBAS FINALIZADAS ---');
}

test();
