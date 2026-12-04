import 'dotenv/config';
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 40 || process.env.JWT_SECRET.includes('REEMPLAZAR')) throw new Error('Define JWT_SECRET aleatorio (mínimo 40 caracteres) en .env.');
if (!process.env.DATABASE_URL) throw new Error('Falta DATABASE_URL. Usa npm run dev para iniciar PostgreSQL local.');
export const config = { port: Number(process.env.PORT || 3001), origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173', secret: process.env.JWT_SECRET, production: process.env.NODE_ENV === 'production' };
config.mailTransport=process.env.MAIL_TRANSPORT||'local';
if(!['local','smtp'].includes(config.mailTransport))throw new Error('MAIL_TRANSPORT debe ser local o smtp.');
if(config.production&&config.mailTransport!=='smtp')throw new Error('Configura MAIL_TRANSPORT=smtp en producción.');
if(config.mailTransport==='smtp'&&['SMTP_HOST','SMTP_USER','SMTP_PASSWORD','SMTP_FROM'].some(k=>!process.env[k]))throw new Error('Completa las variables SMTP antes de enviar correos.');
