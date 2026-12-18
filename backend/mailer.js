// Envio do código de verificação por e-mail (Gmail SMTP).
//
// Credenciais lidas SOMENTE de variáveis de ambiente:
//   GMAIL_USER          — e-mail remetente (ex.: leandro.ads@gmail.com)
//   GMAIL_APP_PASSWORD  — senha de app do Gmail (16 caracteres, gerada em
//                         myaccount.google.com > Segurança > Senhas de app)
// Nunca colocar credencial neste arquivo.
//
// Fallback de desenvolvimento: se as variáveis não estiverem definidas, o
// código é registrado no LOG DO SERVIDOR e a função devolve
// { configured: false }. O código NUNCA é devolvido na resposta HTTP.
const nodemailer = require('nodemailer');

function isConfigured() {
  return Boolean(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);
}

let transporter = null;

function getTransporter() {
  if (!isConfigured()) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: process.env.GMAIL_USER,
        pass: process.env.GMAIL_APP_PASSWORD,
      },
    });
  }
  return transporter;
}

/**
 * Envia o código de 6 dígitos (verificação ou recuperação) para o e-mail.
 * @returns {Promise<{configured: boolean, sent?: boolean, error?: string}>}
 */
async function sendCode(email, code, purpose) {
  const isReset = purpose === 'reset';
  const label = isReset ? 'recuperação de senha' : 'verificação';
  if (!isConfigured()) {
    // Modo fallback de desenvolvimento: só no log do servidor.
    console.log(
      `[mailer] E-mail NÃO configurado (GMAIL_USER/GMAIL_APP_PASSWORD ausentes). ` +
      `Código de ${label} para ${email}: ${code} (válido por 10 minutos)`,
    );
    return { configured: false, sent: false };
  }

  try {
    await getTransporter().sendMail({
      from: `"TelaDesk" <${process.env.GMAIL_USER}>`,
      to: email,
      subject: isReset ? 'TelaDesk — código para recuperar sua senha' : 'TelaDesk — seu código de verificação',
      text:
        `Olá!\n\nSeu código de ${label} do TelaDesk é: ${code}\n\n` +
        `Ele expira em 10 minutos. Se você não pediu este código, ignore este e-mail.\n\n` +
        `— Equipe TelaDesk`,
      html:
        `<p>Olá!</p>` +
        `<p>Seu código de ${label} do TelaDesk é:</p>` +
        `<p style="font-size: 28px; font-weight: bold; letter-spacing: 6px;">${code}</p>` +
        `<p>Ele expira em 10 minutos. Se você não pediu este código, ignore este e-mail.</p>` +
        `<p>— Equipe TelaDesk</p>`,
    });
    return { configured: true, sent: true };
  } catch (err) {
    console.error('[mailer] falha ao enviar e-mail:', err.message);
    return { configured: true, sent: false, error: 'Falha ao enviar o e-mail. Tente novamente.' };
  }
}

function sendVerificationCode(email, code) {
  return sendCode(email, code, 'verify');
}

function sendPasswordResetCode(email, code) {
  return sendCode(email, code, 'reset');
}

/**
 * Envia a confirmação de que a senha foi alterada com sucesso.
 * Não inclui senha, código, token nem link de ação.
 * @returns {Promise<{configured: boolean, sent?: boolean, error?: string}>}
 */
async function sendPasswordChangedConfirmation(email, changedAt = new Date()) {
  const quando = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(changedAt);

  if (!isConfigured()) {
    console.log(
      '[mailer] E-mail NÃO configurado (GMAIL_USER/GMAIL_APP_PASSWORD ausentes). ' +
      `Confirmação de senha alterada não enviada para ${email}.`,
    );
    return { configured: false, sent: false };
  }

  try {
    await getTransporter().sendMail({
      from: `"TelaDesk" <${process.env.GMAIL_USER}>`,
      to: email,
      subject: 'Sua senha do TelaDesk foi alterada',
      text:
        `Olá!\n\n` +
        `Sua senha do TelaDesk foi alterada com sucesso em ${quando} (horário de Brasília).\n\n` +
        `Se foi você, nenhuma ação é necessária.\n\n` +
        `Se não foi você, recupere sua senha imediatamente em ` +
        `https://laugusto.github.io/teladesk/ usando a opção "Esqueci minha senha" ` +
        `e/ou entre em contato conosco.\n\n` +
        `— Equipe TelaDesk`,
      html:
        `<p>Olá!</p>` +
        `<p>Sua senha do TelaDesk foi alterada com sucesso em ${quando} (horário de Brasília).</p>` +
        `<p>Se foi você, nenhuma ação é necessária.</p>` +
        `<p>Se não foi você, recupere sua senha imediatamente em ` +
        `<a href="https://laugusto.github.io/teladesk/">https://laugusto.github.io/teladesk/</a> ` +
        `usando a opção "Esqueci minha senha" e/ou entre em contato conosco.</p>` +
        `<p>— Equipe TelaDesk</p>`,
    });
    return { configured: true, sent: true };
  } catch (err) {
    console.error('[mailer] falha ao enviar confirmação de senha alterada:', err.message);
    return { configured: true, sent: false, error: 'Falha ao enviar o e-mail de confirmação.' };
  }
}

module.exports = {
  sendVerificationCode,
  sendPasswordResetCode,
  sendPasswordChangedConfirmation,
  isConfigured,
};
