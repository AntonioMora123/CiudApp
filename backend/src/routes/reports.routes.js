import { Router } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

import multer from 'multer';

import pool from '../config/db.config.js';
import { requireAuth, requireRole } from '../middleware/auth.middleware.js';

const router = Router();
const evidenceDirectory = path.join(process.cwd(), 'uploads', 'evidence');
fs.mkdirSync(evidenceDirectory, { recursive: true });

const allowedMimeTypes = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);
const allowedExtensions = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp']);

const evidenceUpload = multer({
    storage: multer.diskStorage({
        destination: evidenceDirectory,
        filename: (req, file, callback) => {
            const extension = path.extname(file.originalname).toLowerCase();
            callback(null, `${crypto.randomUUID()}${extension}`);
        }
    }),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (req, file, callback) => {
        const extension = path.extname(file.originalname).toLowerCase();
        callback(null, allowedMimeTypes.has(file.mimetype) && allowedExtensions.has(extension));
    }
});

const categoryMap = {
    'Infraestructura y Edificios': 'Infraestructura',
    'Servicios Básicos (Agua / Luz)': 'Servicios',
    'Conectividad y Laboratorios': 'Conectividad',
    'Áreas Verdes y Limpieza': 'Limpieza',
    'Seguridad y Accesibilidad': 'Seguridad',
    'Mobiliario y Equipamiento': 'Otros'
};

const getCatalogId = async (connection, table, name, fallbackName) => {
    const [rows] = await connection.execute(
        `SELECT * FROM ${table} WHERE nombre = ? LIMIT 1`,
        [name]
    );

    if (rows.length > 0) return rows[0][table === 'categorias' ? 'id_categoria' : 'id_sede'];

    const [fallback] = await connection.execute(
        `SELECT * FROM ${table} WHERE nombre = ? LIMIT 1`,
        [fallbackName]
    );

    return fallback.length > 0
        ? fallback[0][table === 'categorias' ? 'id_categoria' : 'id_sede']
        : null;
};

const getStatusId = async (connection, name) => {
    const [rows] = await connection.execute(
        'SELECT id_estado FROM estados WHERE nombre = ? LIMIT 1',
        [name]
    );

    return rows[0]?.id_estado || null;
};

const parseBoolean = (value) => value === true || value === 'true';

const isValidImageContent = async (filePath, mimeType) => {
    const header = await fsp.readFile(filePath, { encoding: null });

    if (mimeType === 'image/jpeg') {
        return header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
    }
    if (mimeType === 'image/png') {
        return header.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    }
    if (mimeType === 'image/gif') {
        return header.subarray(0, 6).toString() === 'GIF87a'
            || header.subarray(0, 6).toString() === 'GIF89a';
    }
    if (mimeType === 'image/webp') {
        return header.subarray(0, 4).toString() === 'RIFF'
            && header.subarray(8, 12).toString() === 'WEBP';
    }
    return false;
};

const removeEvidenceFile = async (file) => {
    if (!file?.path) return;
    await fsp.unlink(file.path).catch(() => {});
};

const mapReport = (row, history) => {
    const [zone, ...locationParts] = String(row.ubicacion).split(' — ');

    return {
    id: row.folio,
    authorId: row.id_usuario,
    authorName: row.nombre_usuario,
    title: row.titulo,
    category: row.nombre_categoria,
    zone,
    locationRef: locationParts.join(' — '),
    coords: {
        x: row.latitud === null ? 48 : Number(row.latitud),
        y: row.longitud === null ? 45 : Number(row.longitud)
    },
    latitude: row.latitud === null ? null : Number(row.latitud),
    longitude: row.longitud === null ? null : Number(row.longitud),
    status: row.nombre_estado,
    createdAt: row.fecha_creacion,
    evidenceDataUrl: '',
    history: history.map((item) => ({
        status: item.status,
        date: item.date,
        by: item.autor,
        note: item.note
    }))
    };
};

const findReport = async (connection, reportId) => {
    const [rows] = await connection.execute(
        `SELECT
            r.folio,
            r.id_reporte,
            r.id_usuario,
            u.nombre AS nombre_usuario,
            r.titulo,
            c.nombre AS nombre_categoria,
            r.ubicacion,
            r.latitud,
            r.longitud,
            e.nombre AS nombre_estado,
            DATE_FORMAT(r.fecha_creacion, '%Y-%m-%d %H:%i') AS fecha_creacion
         FROM reportes r
         INNER JOIN usuarios u ON u.id_usuario = r.id_usuario
         INNER JOIN categorias c ON c.id_categoria = r.id_categoria
         INNER JOIN estados e ON e.id_estado = r.id_estado
         WHERE r.folio = ?`,
        [reportId]
    );

    if (rows.length === 0) return null;

    const [history] = await connection.execute(
        `SELECT
            e.nombre AS status,
            DATE_FORMAT(h.fecha_cambio, '%Y-%m-%d %H:%i') AS date,
            u.nombre AS autor,
            h.comentario AS note
         FROM historial_reportes h
         INNER JOIN estados e ON e.id_estado = h.id_estado_nuevo
         INNER JOIN usuarios u ON u.id_usuario = h.id_usuario
         WHERE h.id_reporte = (SELECT id_reporte FROM reportes WHERE folio = ?)
         ORDER BY h.fecha_cambio ASC, h.id_historial ASC`,
        [reportId]
    );

    const [evidence] = await connection.execute(
        `SELECT nombre_original, nombre_archivo, tipo_mime, tamano_bytes,
                DATE_FORMAT(fecha_subida, '%Y-%m-%d %H:%i') AS fecha_subida
         FROM evidencias
         WHERE id_reporte = ?
         ORDER BY fecha_subida ASC, id_evidencia ASC`,
        [rows[0].id_reporte]
    );

    const report = mapReport(rows[0], history);
    report.evidence = evidence.map((item) => ({
        ...item,
        url: `/api/reports/${encodeURIComponent(report.id)}/evidence/${encodeURIComponent(item.nombre_archivo)}`
    }));
    report.evidenceUrl = report.evidence[0]?.url || '';
    return report;
};

router.get('/', requireAuth, async (req, res, next) => {
    try {
        const isAuthorized = req.user.role === 'autorizado';
        const conditions = isAuthorized ? '' : 'WHERE r.id_usuario = ?';
        const params = isAuthorized ? [] : [req.user.id];

        const [rows] = await pool.execute(
            `SELECT
                r.folio,
                r.id_usuario,
                u.nombre AS nombre_usuario,
                r.titulo,
                c.nombre AS nombre_categoria,
                r.ubicacion,
                r.latitud,
                r.longitud,
                e.nombre AS nombre_estado,
                DATE_FORMAT(r.fecha_creacion, '%Y-%m-%d %H:%i') AS fecha_creacion
             FROM reportes r
             INNER JOIN usuarios u ON u.id_usuario = r.id_usuario
             INNER JOIN categorias c ON c.id_categoria = r.id_categoria
             INNER JOIN estados e ON e.id_estado = r.id_estado
             ${conditions}
             ORDER BY r.fecha_creacion DESC`,
            params
        );

        const reports = await Promise.all(rows.map(async (row) => {
            const report = await findReport(pool, row.folio);
            return report;
        }));

        return res.json({ success: true, reports });
    } catch (error) {
        next(error);
    }
});

router.get('/:folio/evidence/:filename', requireAuth, async (req, res, next) => {
    try {
        const report = await findReport(pool, req.params.folio);

        if (!report || (req.user.role !== 'autorizado' && report.authorId !== req.user.id)) {
            return res.status(404).json({
                success: false,
                message: 'Evidencia no encontrada.'
            });
        }

        const evidence = report.evidence.find((item) => item.nombre_archivo === req.params.filename);
        if (!evidence || !allowedExtensions.has(path.extname(evidence.nombre_archivo).toLowerCase())) {
            return res.status(404).json({
                success: false,
                message: 'Evidencia no encontrada.'
            });
        }

        const filePath = path.join(evidenceDirectory, evidence.nombre_archivo);
        if (!path.resolve(filePath).startsWith(path.resolve(evidenceDirectory))) {
            return res.status(404).json({
                success: false,
                message: 'Evidencia no encontrada.'
            });
        }

        return res.sendFile(filePath, {
            headers: { 'Content-Type': evidence.tipo_mime }
        });
    } catch (error) {
        next(error);
    }
});

router.get('/:folio', requireAuth, async (req, res, next) => {
    try {
        const report = await findReport(pool, req.params.folio);

        if (!report || (req.user.role !== 'autorizado' && report.authorId !== req.user.id)) {
            return res.status(404).json({
                success: false,
                message: 'Reporte no encontrado.'
            });
        }

        return res.json({ success: true, report });
    } catch (error) {
        next(error);
    }
});

router.post('/', requireAuth, (req, res, next) => {
    evidenceUpload.single('evidence')(req, res, (error) => {
        if (error instanceof multer.MulterError) {
            return res.status(400).json({
                success: false,
                message: error.code === 'LIMIT_FILE_SIZE'
                    ? 'La evidencia no puede superar 5 MB.'
                    : 'No se pudo recibir la evidencia fotográfica.'
            });
        }
        if (error) {
            return res.status(400).json({
                success: false,
                message: 'La evidencia fotográfica no tiene un formato válido.'
            });
        }
        return next();
    });
}, async (req, res, next) => {
    const connection = await pool.getConnection();

    try {
        const userId = req.user.id;
        const title = String(req.body.title || '').trim();
        const description = String(req.body.description || '').trim();
        const categoryName = String(req.body.category || '').trim();
        const zone = String(req.body.zone || '').trim();
        const locationRef = String(req.body.locationRef || '').trim();
        const locationConfirmed = parseBoolean(req.body.locationConfirmed);
        const latitude = req.body.latitude === null || req.body.latitude === undefined || req.body.latitude === ''
            ? null
            : Number(req.body.latitude);
        const longitude = req.body.longitude === null || req.body.longitude === undefined || req.body.longitude === ''
            ? null
            : Number(req.body.longitude);

        if (!title || title.length > 150 || !description || description.length > 10000
            || !categoryName || !zone || !locationRef || locationRef.length > 255 || !locationConfirmed) {
            await removeEvidenceFile(req.file);
            return res.status(400).json({
                success: false,
                message: 'Completa todos los campos y confirma la ubicación.'
            });
        }

        const ubicacion = `${zone} — ${locationRef}`;
        if (ubicacion.length > 255) {
            await removeEvidenceFile(req.file);
            return res.status(400).json({
                success: false,
                message: 'La ubicación es demasiado larga.'
            });
        }

        if ((latitude === null) !== (longitude === null)
            || (latitude !== null && (!Number.isFinite(latitude) || latitude < -90 || latitude > 90))
            || (longitude !== null && (!Number.isFinite(longitude) || longitude < -180 || longitude > 180))) {
            await removeEvidenceFile(req.file);
            return res.status(400).json({
                success: false,
                message: 'Las coordenadas geográficas no son válidas.'
            });
        }

        if (req.file && !(await isValidImageContent(req.file.path, req.file.mimetype))) {
            await removeEvidenceFile(req.file);
            return res.status(400).json({
                success: false,
                message: 'El contenido de la evidencia no corresponde a una imagen válida.'
            });
        }

        const categoryId = await getCatalogId(
            connection,
            'categorias',
            categoryName,
            categoryMap[categoryName] || 'Otros'
        );
        const sedeName = zone.match(/Sede\s+([^ (]+)/i)?.[1] || zone;
        const sedeId = await getCatalogId(connection, 'sedes', sedeName, 'Salamanca');
        const statusId = await getStatusId(connection, 'Reportado');

        if (!categoryId || !sedeId || !statusId) {
            await removeEvidenceFile(req.file);
            return res.status(500).json({
                success: false,
                message: 'No se encontraron los catálogos necesarios en la base de datos.'
            });
        }

        const folio = `CIUD-${new Date().getFullYear()}-${Date.now()}`;
        await connection.beginTransaction();

        const [result] = await connection.execute(
            `INSERT INTO reportes
                (folio, id_usuario, id_categoria, id_sede, id_estado,
                 titulo, descripcion, ubicacion, latitud, longitud, ubicacion_confirmada)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, TRUE)`,
            [folio, userId, categoryId, sedeId, statusId, title, description, ubicacion, latitude, longitude]
        );

        await connection.execute(
            `INSERT INTO historial_reportes
                (id_reporte, id_usuario, id_estado_nuevo, comentario)
             VALUES (?, ?, ?, ?)`,
            [result.insertId, userId, statusId, 'Reporte registrado y ubicación confirmada por el ciudadano.']
        );

        if (req.file) {
            await connection.execute(
                `INSERT INTO evidencias
                    (id_reporte, nombre_original, nombre_archivo, ruta_archivo, tipo_mime, tamano_bytes)
                 VALUES (?, ?, ?, ?, ?, ?)`,
                [
                    result.insertId,
                    req.file.originalname,
                    req.file.filename,
                    `uploads/evidence/${req.file.filename}`,
                    req.file.mimetype,
                    req.file.size
                ]
            );
        }

        await connection.commit();

        return res.status(201).json({
            success: true,
            report: await findReport(connection, folio)
        });
    } catch (error) {
        await connection.rollback();
        await removeEvidenceFile(req.file);
        next(error);
    } finally {
        connection.release();
    }
});

router.patch('/:folio/status', requireAuth, requireRole('autorizado'), async (req, res, next) => {
    const connection = await pool.getConnection();

    try {
        const userId = req.user.id;
        const statusName = String(req.body.status || '').trim();
        const note = String(req.body.note || '').trim();

        if (note.length > 500) {
            return res.status(400).json({
                success: false,
                message: 'La nota de seguimiento es demasiado larga.'
            });
        }

        const newStatusId = await getStatusId(connection, statusName);
        if (!newStatusId) {
            return res.status(400).json({
                success: false,
                message: 'El estado indicado no existe.'
            });
        }

        const [current] = await connection.execute(
            'SELECT id_reporte, id_estado FROM reportes WHERE folio = ?',
            [req.params.folio]
        );

        if (current.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'Reporte no encontrado.'
            });
        }

        await connection.beginTransaction();

        await connection.execute(
            `UPDATE reportes
             SET id_estado = ?, fecha_resolucion = IF(? = 'Resuelto', CURRENT_TIMESTAMP, NULL)
             WHERE id_reporte = ?`,
            [newStatusId, statusName, current[0].id_reporte]
        );

        await connection.execute(
            `INSERT INTO historial_reportes
                (id_reporte, id_usuario, id_estado_anterior, id_estado_nuevo, comentario)
             VALUES (?, ?, ?, ?, ?)`,
            [current[0].id_reporte, userId, current[0].id_estado, newStatusId, note || `Estado actualizado a ${statusName}.`]
        );

        await connection.commit();

        return res.json({
            success: true,
            report: await findReport(connection, req.params.folio)
        });
    } catch (error) {
        await connection.rollback();
        next(error);
    } finally {
        connection.release();
    }
});

export default router;
