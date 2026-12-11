import crypto from 'node:crypto';

import pool from '../config/db.config.js';

const COOKIE_NAME = 'ciudapp_session';
const DEFAULT_TTL_SECONDS = 24 * 60 * 60;

const getSessionTtl = () => {
    const configured = Number(process.env.SESSION_TTL_SECONDS);
    return Number.isInteger(configured) && configured > 0
        ? configured
        : DEFAULT_TTL_SECONDS;
};

const parseCookies = (header = '') => Object.fromEntries(
    header
        .split(';')
        .map((part) => part.trim().split('='))
        .filter(([key, value]) => key && value)
        .map(([key, ...value]) => [key, decodeURIComponent(value.join('='))])
);

export const getSessionId = (req) => parseCookies(req.headers.cookie)[COOKIE_NAME];

const cookieOptions = () => [
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${getSessionTtl()}`,
    ...(process.env.NODE_ENV === 'production' ? ['Secure'] : [])
].join('; ');

export const setSessionCookie = (res, sessionId) => {
    res.setHeader(
        'Set-Cookie',
        `${COOKIE_NAME}=${encodeURIComponent(sessionId)}; ${cookieOptions()}`
    );
};

export const clearSessionCookie = (res) => {
    res.setHeader(
        'Set-Cookie',
        `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
    );
};

export const createSession = async (userId) => {
    const sessionId = crypto.randomBytes(32).toString('hex');
    const expires = Math.floor(Date.now() / 1000) + getSessionTtl();
    const data = JSON.stringify({ userId });

    await pool.execute(
        `INSERT INTO sesiones (session_id, expires, data)
         VALUES (?, ?, ?)` ,
        [sessionId, expires, data]
    );

    return sessionId;
};

export const deleteSession = async (sessionId) => {
    if (!sessionId) return;

    await pool.execute(
        'DELETE FROM sesiones WHERE session_id = ?',
        [sessionId]
    );
};

export const requireAuth = async (req, res, next) => {
    try {
        const sessionId = getSessionId(req);

        if (!sessionId) {
            return res.status(401).json({
                success: false,
                message: 'Debes iniciar sesión para continuar.'
            });
        }

        const [sessions] = await pool.execute(
            `SELECT s.data, u.id_usuario, u.nombre, u.correo, r.nombre AS nombre_rol
             FROM sesiones s
             INNER JOIN usuarios u ON u.id_usuario = JSON_UNQUOTE(JSON_EXTRACT(s.data, '$.userId'))
             INNER JOIN roles r ON r.id_rol = u.id_rol
             WHERE s.session_id = ? AND s.expires > UNIX_TIMESTAMP() AND u.activo = TRUE`,
            [sessionId]
        );

        if (sessions.length === 0) {
            clearSessionCookie(res);
            return res.status(401).json({
                success: false,
                message: 'La sesión no es válida o ha expirado.'
            });
        }

        req.sessionId = sessionId;
        req.user = {
            id: sessions[0].id_usuario,
            name: sessions[0].nombre,
            email: sessions[0].correo,
            role: sessions[0].nombre_rol === 'Usuario autorizado'
                ? 'autorizado'
                : 'ciudadano'
        };

        return next();
    } catch (error) {
        return next(error);
    }
};

export const requireRole = (...roles) => (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
        return res.status(403).json({
            success: false,
            message: 'No tienes permisos suficientes para realizar esta acción.'
        });
    }

    return next();
};
