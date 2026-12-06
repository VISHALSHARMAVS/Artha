import { getDb } from '../database/db.js';

export interface CategoryRecord {
  id: string;
  user_id: string | null;
  name: string;
  type: 'INCOME' | 'EXPENSE';
  icon_name: string;
  color_hex: string;
  parent_id: string | null;
  is_system: number;
  created_at: string;
}

export class CategoryRepository {
  static async listForUser(userId: string): Promise<CategoryRecord[]> {
    const db = getDb();
    return db.queryAll<CategoryRecord>(
      `SELECT * FROM categories 
       WHERE user_id = ? OR is_system = 1
       ORDER BY type DESC, name ASC`,
      [userId]
    );
  }

  static async findById(id: string): Promise<CategoryRecord | null> {
    const db = getDb();
    const row = await db.queryOne<CategoryRecord>('SELECT * FROM categories WHERE id = ?', [id]);
    return row || null;
  }

  static async findByName(name: string, userId: string): Promise<CategoryRecord | null> {
    const db = getDb();
    const row = await db.queryOne<CategoryRecord>(
      `SELECT * FROM categories 
       WHERE (user_id = ? OR is_system = 1) AND LOWER(name) = LOWER(?)
       LIMIT 1`,
      [userId, name]
    );
    return row || null;
  }

  static async create(data: {
    id: string;
    user_id: string;
    name: string;
    type: 'INCOME' | 'EXPENSE';
    icon_name: string;
    color_hex: string;
  }): Promise<CategoryRecord> {
    const db = getDb();
    await db.execute(
      `INSERT INTO categories (id, user_id, name, type, icon_name, color_hex, is_system)
       VALUES (?, ?, ?, ?, ?, ?, 0)`,
      [data.id, data.user_id, data.name, data.type, data.icon_name, data.color_hex]
    );

    return (await this.findById(data.id))!;
  }
}
