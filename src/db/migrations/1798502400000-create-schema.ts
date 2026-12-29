import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateSchema1798502400000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE users (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT,
        email VARCHAR(254) NOT NULL,
        name VARCHAR(100) NOT NULL,
        password_hash VARCHAR(255) NOT NULL,
        role ENUM('MEMBER', 'ADMIN') NOT NULL DEFAULT 'MEMBER',
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY users_email_unique (email)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE lessons (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT,
        title VARCHAR(120) NOT NULL,
        starts_at DATETIME NOT NULL,
        duration_minutes INT UNSIGNED NOT NULL,
        capacity INT UNSIGNED NOT NULL,
        cancelled_at DATETIME NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        KEY lessons_starts_at_index (starts_at, id),
        CONSTRAINT lessons_capacity_positive CHECK (capacity > 0),
        CONSTRAINT lessons_duration_positive CHECK (duration_minutes > 0)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE bookings (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT,
        lesson_id INT UNSIGNED NOT NULL,
        user_id INT UNSIGNED NOT NULL,
        status ENUM('CONFIRMED', 'WAITLISTED', 'CANCELLED') NOT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        cancelled_at DATETIME NULL,
        active TINYINT UNSIGNED GENERATED ALWAYS AS (IF(status = 'CANCELLED', NULL, 1)) STORED,
        PRIMARY KEY (id),
        UNIQUE KEY bookings_one_active_unique (lesson_id, user_id, active),
        KEY bookings_lesson_status_index (lesson_id, status, id),
        KEY bookings_user_index (user_id, id),
        CONSTRAINT bookings_lesson_foreign FOREIGN KEY (lesson_id) REFERENCES lessons (id),
        CONSTRAINT bookings_user_foreign FOREIGN KEY (user_id) REFERENCES users (id)
      )
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE bookings');
    await queryRunner.query('DROP TABLE lessons');
    await queryRunner.query('DROP TABLE users');
  }
}
