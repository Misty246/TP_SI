const ModbusRTU = require("modbus-serial");
const db = require("../db");
const { sendAlarmEmail } = require("./alarmMailer");

async function ensureAlarmSchema() {
    const [stateColumns] = await db.query("SHOW COLUMNS FROM alarms LIKE 'last_state'");
    if (stateColumns.length === 0) {
        await db.query(
            "ALTER TABLE alarms ADD COLUMN last_state ENUM('normal', 'high', 'low') NOT NULL DEFAULT 'normal'"
        );
    }

    const [recipientColumns] = await db.query("SHOW COLUMNS FROM alarms LIKE 'destinataires'");
    if (recipientColumns.length === 0) {
        await db.query('ALTER TABLE alarms ADD COLUMN destinataires JSON NULL');
    }

    const legacyRecipients = (process.env.ALERT_EMAIL_TO || '')
        .split(',')
        .map(email => email.trim())
        .filter(Boolean);

    if (legacyRecipients.length > 0) {
        await db.query(
            'UPDATE alarms SET destinataires = ? WHERE destinataires IS NULL',
            [JSON.stringify(legacyRecipients)]
        );
    }
}

function getAlarmState(value, alarm) {
    if (value >= alarm.seuil_haut) return 'high';
    if (value <= alarm.seuil_bas) return 'low';
    return 'normal';
}

/**
 * Fonction pour interroger un automate et enregistrer ses variables
 * @param {Object} machine - Objet machine contenant { id, ip_address, nom }
 */
async function pollMachine(machine) {
    const client = new ModbusRTU();
    const notifications = [];

    try {
        // 1. Connexion à l'automate via son IP (Port standard Modbus TCP : 502)
        await client.connectTCP(machine.ip_address, { port: 502 });
        client.setID(1); // ID de l'esclave Modbus (généralement 1)
        console.log(`[Modbus] Connecté à la machine : ${machine.nom} (${machine.ip_address})`);

        // 2. Récupérer depuis la base de données les variables associées à cette machine
        const [variables] = await db.query(
            'SELECT * FROM variable WHERE machine_id = ?', 
            [machine.id]
        );

        if (variables.length === 0) {
            console.log(`[Modbus] Aucune variable configurée pour ${machine.nom}`);
            client.close();
            return;
        }

        // 3. Pour chaque variable, lire sa valeur sur l'automate
        for (const v of variables) {
            // adresse_memoire dans la base (ex: "0", "40001", etc.) convertie en nombre
            const address = parseInt(v.adresse_memoire, 10);

            if (isNaN(address)) {
                console.warn(`[Modbus] Adresse mémoire invalide pour la variable ${v.nom}`);
                continue;
            }

            // Lecture d'un registre (Holding Register)
            // Note: readHoldingRegisters lit un tableau, on prend le premier élément [0]
            const data = await client.readHoldingRegisters(address, 1);
            const valeurLue = data.data[0];

            console.log(`[Modbus] ${v.nom} (Adr: ${address}) = ${valeurLue} ${v.unite || ''}`);

            const [alarms] = await db.query(
                'SELECT id, seuil_haut, seuil_bas, message, destinataires, last_state FROM alarms WHERE variable_id = ?',
                [v.id]
            );

            await db.query(
                'INSERT INTO historique (variable_id, valeur) VALUES (?, ?)',
                [v.id, valeurLue]
            );

            for (const alarm of alarms) {
                const state = getAlarmState(valeurLue, alarm);

                if (state === 'normal') {
                    if (alarm.last_state !== 'normal') {
                        await db.query(
                            "UPDATE alarms SET last_state = 'normal' WHERE id = ?",
                            [alarm.id]
                        );
                    }
                    continue;
                }

                if (state === alarm.last_state) continue;

                notifications.push({ alarm, variable: v, value: valeurLue, state });
            }
        }

        client.close();

        for (const notification of notifications) {
            try {
                await sendAlarmEmail({
                    ...notification,
                    machine
                });
            } catch (error) {
                console.error(
                    `[Alarme] Échec de l'envoi pour l'alarme ${notification.alarm.id} :`,
                    error.message
                );
                continue;
            }

            try {
                await db.query(
                    'UPDATE alarms SET last_state = ? WHERE id = ?',
                    [notification.state, notification.alarm.id]
                );
                console.log(`[Alarme] E-mail envoyé pour l'alarme ${notification.alarm.id}`);
            } catch (error) {
                console.error(
                    `[Alarme] E-mail envoyé, mais état non mémorisé pour l'alarme ${notification.alarm.id} :`,
                    error.message
                );
            }
        }
    } catch (error) {
        console.error(`[Modbus Erreur] Impossible de communiquer avec ${machine.nom} (${machine.ip_address}) :`, error.message);
        try { client.close(); } catch (e) {}
    }
}

module.exports = { pollMachine, ensureAlarmSchema };