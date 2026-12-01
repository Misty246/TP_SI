const { Resend } = require('resend');

async function sendAlarmEmail({ alarm, variable, machine, value, state }) {
    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.RESEND_FROM;

    if (!apiKey || !from) {
        throw new Error('RESEND_API_KEY et RESEND_FROM doivent être configurés');
    }

    const recipients = alarm.destinataires
        ? (typeof alarm.destinataires === 'string'
            ? JSON.parse(alarm.destinataires)
            : alarm.destinataires)
        : (process.env.ALERT_EMAIL_TO || '').split(',').map(email => email.trim()).filter(Boolean);

    if (!Array.isArray(recipients) || recipients.length === 0) {
        throw new Error('Aucun destinataire n’est défini pour cette alarme');
    }

    const threshold = state === 'high' ? alarm.seuil_haut : alarm.seuil_bas;
    const direction = state === 'high' ? 'supérieure' : 'inférieure';
    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send({
        from,
        to: recipients,
        subject: `Alarme ${state === 'high' ? 'haute' : 'basse'} : ${variable.nom}`,
        text: [
            `Machine : ${machine.nom}`,
            `Variable : ${variable.nom}`,
            `Valeur mesurée : ${value}${variable.unite ? ` ${variable.unite}` : ''}`,
            `Seuil ${state === 'high' ? 'haut' : 'bas'} : ${threshold}`,
            `La valeur est ${direction} au seuil configuré.`,
            `Message : ${alarm.message}`
        ].join('\n')
    });

    if (error) {
        throw new Error(`Erreur Resend (${error.name}) : ${error.message}`);
    }
}

module.exports = { sendAlarmEmail };
