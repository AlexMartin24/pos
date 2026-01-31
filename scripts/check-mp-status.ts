import axios from 'axios';
import 'dotenv/config';

const ACCESS_TOKEN = process.env.MP_ACCESS_TOKEN;

if (!ACCESS_TOKEN) {
  console.error('❌ Error: MP_ACCESS_TOKEN no encontrado en .env');
  process.exit(1);
}

console.log(`🔑 Usando Token: ${ACCESS_TOKEN.substring(0, 15)}...`);

async function checkStatus() {
  try {
    // 1. Verificar información del usuario (Vendedor)
    console.log('\n🔍 Consultando /users/me ...');
    const userRes = await axios.get('https://api.mercadopago.com/users/me', {
      headers: { Authorization: `Bearer ${ACCESS_TOKEN}` }
    });
    
    const user = userRes.data;
    console.log(`   ID: ${user.id}`);
    console.log(`   Nickname: ${user.nickname}`);
    console.log(`   Site: ${user.site_id}`);
    console.log(`   Tags: ${JSON.stringify(user.tags)}`);
    console.log(`   Points: ${JSON.stringify(user.points)}`);
    
    const isTestUser = user.tags.includes('test_user');
    if (isTestUser) {
        console.warn('⚠️  ADVERTENCIA: Este es un USUARIO DE PRUEBA (test_user).');
        console.warn('    Aunque uses credenciales APP_USR, todo ocurrirá en el Sandbox.');
    } else {
        console.log('✅ Tipo de Usuario: REAL (Producción)');
    }

    // 2. Intentar crear una preferencia para ver las URLs generadas
    console.log('\n🔍 Creando Preferencia de Prueba ...');
    const prefRes = await axios.post('https://api.mercadopago.com/checkout/preferences', {
      items: [{
        title: 'Test de Producción',
        quantity: 1,
        currency_id: 'ARS',
        unit_price: 10.0
      }],
      back_urls: {
        success: 'https://www.google.com',
        failure: 'https://www.google.com',
        pending: 'https://www.google.com'
      }
    }, {
      headers: { Authorization: `Bearer ${ACCESS_TOKEN}` }
    });

    const pref = prefRes.data;
    console.log('   Preferencia creada ID:', pref.id);
    console.log('   init_point (PROD):    ', pref.init_point);
    console.log('   sandbox_init_point:   ', pref.sandbox_init_point);
    
    if (pref.init_point && !pref.init_point.includes('sandbox')) {
        console.log('✅ URL de Producción generada correctamente.');
    } else {
        console.warn('⚠️  La URL "init_point" parece apuntar a sandbox o no se generó como esperábamos.');
    }

  } catch (error: any) {
    console.error('❌ Error en el diagnóstico:', error.response?.data || error.message);
  }
}

checkStatus();
