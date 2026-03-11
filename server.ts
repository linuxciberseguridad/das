import express from 'express';
import { createServer as createViteServer } from 'vite';
import pg from 'pg';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import nodemailer from 'nodemailer';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const { Pool } = pg;
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

const JWT_SECRET = process.env.JWT_SECRET || 'bwp_secret_2026';

// Email Transporter
const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.GMAIL_EMAIL,
    pass: process.env.GMAIL_PASSWORD,
  },
});

async function initDb() {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        email VARCHAR(255) UNIQUE NOT NULL,
        password VARCHAR(255) NOT NULL,
        address TEXT,
        country VARCHAR(100),
        user_type VARCHAR(20) DEFAULT 'individual', -- 'individual' or 'company'
        company_name VARCHAR(255),
        company_location TEXT,
        company_phone VARCHAR(50),
        is_verified BOOLEAN DEFAULT FALSE,
        verification_token VARCHAR(255),
        reset_token VARCHAR(255),
        profile_image TEXT,
        api_token VARCHAR(255) UNIQUE,
        mfa_enabled BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS devices (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        name VARCHAR(255) NOT NULL,
        type VARCHAR(50) NOT NULL,
        ip VARCHAR(50) NOT NULL,
        status VARCHAR(50) NOT NULL,
        os VARCHAR(100),
        department VARCHAR(100),
        cpu INTEGER,
        ram INTEGER,
        disk INTEGER,
        protection_active BOOLEAN DEFAULT TRUE,
        vulnerabilities TEXT[],
        policies TEXT[],
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS incidents (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        title VARCHAR(255) NOT NULL,
        severity VARCHAR(50) NOT NULL,
        status VARCHAR(50) NOT NULL,
        target VARCHAR(255) NOT NULL,
        target_type VARCHAR(50) NOT NULL,
        department VARCHAR(100),
        timestamp VARCHAR(100),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);
    console.log('Database initialized');
  } catch (err) {
    console.error('Error initializing database:', err);
  } finally {
    client.release();
  }
}

async function seedUserData(userId: number) {
  const client = await pool.connect();
  try {
    // Seed Devices
    const devices = [
      { name: 'SRV-PROD-SQL', type: 'Server', ip: '10.0.4.12', status: 'Online', os: 'Windows Server 2022', department: 'IT INFRASTRUCTURE', cpu: 45, ram: 72, disk: 30, vulnerabilities: ['CVE-2023-24880', 'CVE-2023-24881'], policies: ['p1', 'p2', 'p3'] },
      { name: 'CEO-LAPTOP', type: 'PC', ip: '192.168.1.45', status: 'Critical', os: 'Windows 11 Pro', department: 'ADMINISTRACIÓN', cpu: 88, ram: 92, disk: 15, vulnerabilities: ['CVE-2024-0001'], policies: ['p1', 'p2'] },
      { name: 'CAM-ENTRANCE-01', type: 'Camera', ip: '10.0.5.101', status: 'Online', os: 'BWP-OS v2.1', department: 'SEGURIDAD FÍSICA', cpu: 12, ram: 25, disk: 88, vulnerabilities: [], policies: ['p3'] },
      { name: 'GCP-NODE-01', type: 'Server', ip: '35.230.12.4', status: 'Online', os: 'Ubuntu 22.04 LTS', department: 'DATACENTER CORE', cpu: 32, ram: 45, disk: 12, vulnerabilities: ['CVE-2023-32233'], policies: ['p1', 'p3'] },
      { name: 'MARKETING-PC-01', type: 'PC', ip: '192.168.1.102', status: 'Online', os: 'Windows 10 Pro', department: 'Ventas', cpu: 22, ram: 35, disk: 45, vulnerabilities: [], policies: ['p1'] },
      { name: 'HR-MANAGER-PC', type: 'PC', ip: '192.168.1.105', status: 'Online', os: 'Windows 11 Home', department: 'Recursos Humanos', cpu: 15, ram: 40, disk: 60, vulnerabilities: [], policies: ['p1', 'p2'] },
    ];

    for (const d of devices) {
      await client.query(
        `INSERT INTO devices (user_id, name, type, ip, status, os, department, cpu, ram, disk, vulnerabilities, policies) 
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [userId, d.name, d.type, d.ip, d.status, d.os, d.department, d.cpu, d.ram, d.disk, d.vulnerabilities, d.policies]
      );
    }

    // Seed Incidents
    const incidents = [
      { title: 'Infiltración Bloqueada', severity: 'Critical', status: 'Blocked', target: 'SRV-PROD-SQL', target_type: 'Server', department: 'IT INFRASTRUCTURE', timestamp: 'Hace 2 min' },
      { title: 'Vulnerabilidad CVE Detectada', severity: 'High', status: 'Pending', target: 'CEO-LAPTOP', target_type: 'PC', department: 'ADMINISTRACIÓN', timestamp: 'Hace 15 min' },
      { title: 'BWP Agent Sync Success', severity: 'Low', status: 'Monitoring', target: 'GCP-NODE-01', target_type: 'Server', department: 'DATACENTER CORE', timestamp: 'Hace 1 hora' },
    ];

    for (const i of incidents) {
      await client.query(
        `INSERT INTO incidents (user_id, title, severity, status, target, target_type, department, timestamp) 
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [userId, i.title, i.severity, i.status, i.target, i.target_type, i.department, i.timestamp]
      );
    }
  } finally {
    client.release();
  }
}

async function startServer() {
  await initDb();
  const app = express();
  app.use(cors());
  app.use(express.json());

  // --- AUTH ROUTES ---

  // Register
  app.post('/api/auth/register', async (req, res) => {
    const { 
      name, email, password, address, country, 
      userType, companyName, companyLocation, companyPhone 
    } = req.body;

    try {
      // Check if user exists
      const userExists = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
      if (userExists.rows.length > 0) {
        return res.status(400).json({ message: 'El correo ya está registrado.' });
      }

      // Validate corporate email if company
      if (userType === 'company') {
        const publicDomains = ['gmail.com', 'outlook.com', 'hotmail.com', 'yahoo.com', 'icloud.com'];
        const domain = email.split('@')[1];
        if (publicDomains.includes(domain)) {
          return res.status(400).json({ message: 'Las empresas deben usar correos corporativos.' });
        }
      }

      const hashedPassword = await bcrypt.hash(password, 10);
      const verificationToken = crypto.randomBytes(32).toString('hex');
      const apiToken = 'BWP-' + Math.random().toString(36).substr(2, 9).toUpperCase();

      const newUser = await pool.query(
        `INSERT INTO users 
        (name, email, password, address, country, user_type, company_name, company_location, company_phone, verification_token, api_token) 
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING *`,
        [name, email, hashedPassword, address, country, userType, companyName, companyLocation, companyPhone, verificationToken, apiToken]
      );

      const userId = newUser.rows[0].id;
      await seedUserData(userId);

      // Send Verification Email
      const verificationUrl = `${process.env.APP_URL || 'http://localhost:3000'}/#/verify?token=${verificationToken}`;
      
      const mailOptions = {
        from: `"BWP Security" <${process.env.GMAIL_EMAIL}>`,
        to: email,
        subject: 'Verifica tu cuenta BWP Platform',
        html: `
          <div style="font-family: 'Inter', sans-serif; max-width: 600px; margin: auto; border: 1px solid #eee; padding: 40px; border-radius: 10px;">
            <h2 style="color: #8B1E1E; text-align: center;">Bienvenido a BWP Platform</h2>
            <p>Hola <strong>${name}</strong>,</p>
            <p>Gracias por registrarte en nuestra plataforma de ciberseguridad. Para activar tu cuenta, por favor haz clic en el siguiente botón:</p>
            <div style="text-align: center; margin: 30px 0;">
              <a href="${verificationUrl}" style="background-color: #8B1E1E; color: white; padding: 15px 25px; text-decoration: none; border-radius: 5px; font-weight: bold;">VERIFICAR MI CUENTA</a>
            </div>
            <p style="font-size: 12px; color: #666;">Si no creaste esta cuenta, puedes ignorar este correo.</p>
            <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;">
            <p style="text-align: center; font-size: 10px; color: #999;">&copy; 2026 BWP Cybersecurity Protection Platform</p>
          </div>
        `,
      };

      await transporter.sendMail(mailOptions);

      res.status(201).json({ success: true, message: 'Registro exitoso. Revisa tu correo para verificar tu cuenta.' });
    } catch (err) {
      console.error(err);
      res.status(500).json({ message: 'Error en el servidor.' });
    }
  });

  // Verify Email
  app.get('/api/auth/verify/:token', async (req, res) => {
    const { token } = req.params;
    try {
      const result = await pool.query(
        'UPDATE users SET is_verified = TRUE, verification_token = NULL WHERE verification_token = $1 RETURNING *',
        [token]
      );

      if (result.rows.length === 0) {
        return res.status(400).json({ success: false, message: 'Token inválido o cuenta ya verificada.' });
      }

      res.json({ success: true, message: 'Cuenta verificada exitosamente. Ya puedes iniciar sesión.' });
    } catch (err) {
      console.error('Verification error:', err);
      res.status(500).json({ message: 'Error al procesar la verificación.' });
    }
  });

  // Login
  app.post('/api/auth/login', async (req, res) => {
    const { email, password } = req.body;
    try {
      const result = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
      if (result.rows.length === 0) {
        return res.status(400).json({ message: 'Credenciales inválidas.' });
      }

      const user = result.rows[0];
      if (!user.is_verified) {
        return res.status(401).json({ message: 'Por favor verifica tu correo antes de entrar.' });
      }

      const isMatch = await bcrypt.compare(password, user.password);
      if (!isMatch) {
        return res.status(400).json({ message: 'Credenciales inválidas.' });
      }

      const token = jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });
      
      // Remove password from response
      delete user.password;
      
      res.json({ token, user });
    } catch (err) {
      res.status(500).json({ message: 'Error en el servidor.' });
    }
  });

  // Forgot Password
  app.post('/api/auth/forgot-password', async (req, res) => {
    const { email } = req.body;
    try {
      const result = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
      if (result.rows.length === 0) {
        return res.status(404).json({ message: 'Correo no encontrado.' });
      }

      const resetToken = crypto.randomBytes(32).toString('hex');
      await pool.query('UPDATE users SET reset_token = $1 WHERE email = $2', [resetToken, email]);

      const resetUrl = `${process.env.APP_URL || 'http://localhost:3000'}/#/reset-password?token=${resetToken}`;

      const mailOptions = {
        from: `"BWP Security" <${process.env.GMAIL_EMAIL}>`,
        to: email,
        subject: 'Recupera tu contraseña - BWP Platform',
        html: `
          <div style="font-family: 'Inter', sans-serif; max-width: 600px; margin: auto; border: 1px solid #eee; padding: 40px; border-radius: 10px;">
            <h2 style="color: #8B1E1E; text-align: center;">Recuperación de Contraseña</h2>
            <p>Has solicitado restablecer tu contraseña. Haz clic en el siguiente botón para continuar:</p>
            <div style="text-align: center; margin: 30px 0;">
              <a href="${resetUrl}" style="background-color: #8B1E1E; color: white; padding: 15px 25px; text-decoration: none; border-radius: 5px; font-weight: bold;">RESTABLECER CONTRASEÑA</a>
            </div>
            <p style="font-size: 12px; color: #666;">Este enlace expirará en 1 hora.</p>
          </div>
        `,
      };

      await transporter.sendMail(mailOptions);
      res.json({ success: true, message: 'Se ha enviado un enlace a tu correo.' });
    } catch (err) {
      res.status(500).json({ message: 'Error en el servidor.' });
    }
  });

  // Reset Password
  app.post('/api/auth/reset-password', async (req, res) => {
    const { token, newPassword } = req.body;
    try {
      const hashedPassword = await bcrypt.hash(newPassword, 10);
      
      const result = await pool.query(
        'UPDATE users SET password = $1, reset_token = NULL WHERE reset_token = $2 RETURNING *',
        [hashedPassword, token]
      );

      if (result.rows.length === 0) {
        return res.status(400).json({ message: 'Token inválido o expirado.' });
      }

      res.json({ success: true, message: 'Contraseña actualizada correctamente.' });
    } catch (err) {
      console.error('Reset password error:', err);
      res.status(500).json({ message: 'Error en el servidor.' });
    }
  });

  // Update Profile
  app.put('/api/user/profile', async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ message: 'No autorizado' });

    const token = authHeader.split(' ')[1];
    try {
      const decoded = jwt.verify(token, JWT_SECRET) as { id: number };
      const { name, address, profileImage, mfaEnabled } = req.body;

      const result = await pool.query(
        'UPDATE users SET name = $1, address = $2, profile_image = $3, mfa_enabled = $4 WHERE id = $5 RETURNING *',
        [name, address, profileImage, mfaEnabled, decoded.id]
      );

      const user = result.rows[0];
      delete user.password;
      res.json(user);
    } catch (err) {
      res.status(401).json({ message: 'Token inválido' });
    }
  });

  // --- DEVICE ROUTES ---
  app.get('/api/devices', async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ message: 'No autorizado' });

    const token = authHeader.split(' ')[1];
    try {
      const decoded = jwt.verify(token, JWT_SECRET) as { id: number };
      const result = await pool.query('SELECT * FROM devices WHERE user_id = $1 ORDER BY created_at DESC', [decoded.id]);
      res.json(result.rows);
    } catch (err) {
      res.status(401).json({ message: 'Token inválido' });
    }
  });

  app.delete('/api/devices/:id', async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ message: 'No autorizado' });

    const token = authHeader.split(' ')[1];
    try {
      const decoded = jwt.verify(token, JWT_SECRET) as { id: number };
      const { id } = req.params;
      await pool.query('DELETE FROM devices WHERE id = $1 AND user_id = $2', [id, decoded.id]);
      res.json({ message: 'Dispositivo eliminado' });
    } catch (err) {
      res.status(401).json({ message: 'Token inválido' });
    }
  });

  // --- INCIDENT ROUTES ---
  app.get('/api/incidents', async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ message: 'No autorizado' });

    const token = authHeader.split(' ')[1];
    try {
      const decoded = jwt.verify(token, JWT_SECRET) as { id: number };
      const result = await pool.query('SELECT * FROM incidents WHERE user_id = $1 ORDER BY created_at DESC', [decoded.id]);
      res.json(result.rows);
    } catch (err) {
      res.status(401).json({ message: 'Token inválido' });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, 'dist')));
    app.get('*', (req, res) => {
      res.sendFile(path.join(__dirname, 'dist', 'index.html'));
    });
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running at http://localhost:${PORT}`);
  });
}

startServer();
