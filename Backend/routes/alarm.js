const express = require('express');
const router = express.Router();
const db = require('../db'); 

function readAlarmInput(body = {}) {
    if (!body || typeof body !== 'object') {
        return null;
    }

    if (
        body.variable_id === undefined ||
        body.variable_id === null ||
        body.variable_id === '' ||
        body.seuil_haut === undefined ||
        body.seuil_haut === null ||
        body.seuil_haut === '' ||
        body.seuil_bas === undefined ||
        body.seuil_bas === null ||
        body.seuil_bas === ''
    ) {
        return null;
    }

    const variableId = Number(body.variable_id);
    const seuilHaut = Number(body.seuil_haut);
    const seuilBas = Number(body.seuil_bas);
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    const rawRecipients = body.destinataires;
    const recipients = Array.isArray(rawRecipients)
        ? [...new Set(rawRecipients.map(email =>
            typeof email === 'string' ? email.trim() : ''
        ))]
        : [];
    const emailPattern = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

    if (
        !Number.isInteger(variableId) ||
        variableId <= 0 ||
        !Number.isFinite(seuilHaut) ||
        !Number.isFinite(seuilBas) ||
        seuilBas >= seuilHaut ||
        !message ||
        message.length > 255 ||
        !Array.isArray(rawRecipients) ||
        rawRecipients.some(email => typeof email !== 'string' || !email.trim()) ||
        recipients.length === 0 ||
        recipients.some(email => !emailPattern.test(email))
    ) {
        return null;
    }

    return { variableId, seuilHaut, seuilBas, message, recipients };
}

function parseRecipients(value) {
    if (value === null || value === undefined || value === '') {
        return [];
    }

    const recipients = typeof value === 'string' ? JSON.parse(value) : value;
    if (!Array.isArray(recipients)) {
        throw new Error('Format de destinataires invalide en base');
    }

    return recipients;
}

// 1. Récupérer toutes les alarmes
router.get('/alarm', async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM alarms');
        res.json(rows.map(alarm => ({
            ...alarm,
            destinataires: parseRecipients(alarm.destinataires)
        })));
    } catch (err) {
        console.error('Erreur lors de la récupération des alarmes :', err);
        res.status(500).json({ error: 'Erreur serveur' });
    }
});

// 2. Ajouter une alarme (via le formulaire de l'opérateur)
router.post('/alarm', async (req, res) => {
    try {
        const alarm = readAlarmInput(req.body);

        if (!alarm) {
            return res.status(400).json({
                error: 'Une variable, des seuils valides, un message et au moins un e-mail destinataire sont requis'
            });
        }

        const query = 'INSERT INTO alarms (variable_id, seuil_haut, seuil_bas, message, destinataires) VALUES (?, ?, ?, ?, ?)';
        const [result] = await db.query(query, [
            alarm.variableId,
            alarm.seuilHaut,
            alarm.seuilBas,
            alarm.message,
            JSON.stringify(alarm.recipients)
        ]);

        res.status(201).json({ 
            message: 'Alarme ajoutée avec succès', 
            alarmId: result.insertId 
        });
    } catch (err) {
        console.error('Erreur lors de l\'insertion de l\'alarme :', err);
        res.status(500).json({ error: 'Erreur serveur' });
    }
});

// 3. Modifier une alarme
router.patch('/alarm/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const alarm = readAlarmInput(req.body);

        if (!alarm) {
            return res.status(400).json({
                error: 'Une variable, des seuils valides, un message et au moins un e-mail destinataire sont requis'
            });
        }

        const query = "UPDATE alarms SET variable_id = ?, seuil_haut = ?, seuil_bas = ?, message = ?, destinataires = ?, last_state = 'normal' WHERE id = ?";
        const [result] = await db.query(query, [
            alarm.variableId,
            alarm.seuilHaut,
            alarm.seuilBas,
            alarm.message,
            JSON.stringify(alarm.recipients),
            id
        ]);

        if (result.affectedRows === 0) {
            return res.status(404).json({ error: 'Alarme introuvable' });
        }

        res.json({ message: 'Alarme mise à jour avec succès' });
    } catch (err) {
        console.error('Erreur lors de la mise à jour de l\'alarme :', err);
        res.status(500).json({ error: 'Erreur serveur' });
    }
});

router.delete('/alarm/:id', async (req, res) => {
    try {
        await db.query('DELETE FROM alarms WHERE id = ?', [req.params.id]);
        res.json({ message: 'Alarme supprimée avec succès' });
    } catch (err) {
        console.error('Erreur lors de la suppression de l\'alarme :', err);
        res.status(500).json({ error: 'Erreur serveur' });
    }
});

module.exports = router;