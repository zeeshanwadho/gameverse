-- ============================================================================
--  GAMEVERSE  ::  MySQL Schema  (database: gameverse_db)
--  Run with:  mysql -u root -p < database.sql
--  MySQL 8.0+  |  InnoDB / utf8mb4
-- ============================================================================

DROP DATABASE IF EXISTS gameverse_db;
CREATE DATABASE gameverse_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;
USE gameverse_db;

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 1;

-- ---------------------------------------------------------------------------
--  1. USERS
-- ---------------------------------------------------------------------------
CREATE TABLE users (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  username        VARCHAR(32)  NOT NULL,
  email           VARCHAR(120) NOT NULL,
  password_hash   VARCHAR(255) NOT NULL,          -- bcrypt / pbkdf2 - never plain text
  avatar          VARCHAR(40)  NOT NULL DEFAULT 'nova',
  title           VARCHAR(40)  NOT NULL DEFAULT 'Beginner',
  total_xp        INT UNSIGNED NOT NULL DEFAULT 0,
  total_points    BIGINT UNSIGNED NOT NULL DEFAULT 0,
  games_played    INT UNSIGNED NOT NULL DEFAULT 0,
  wins            INT UNSIGNED NOT NULL DEFAULT 0,
  challenges_done INT UNSIGNED NOT NULL DEFAULT 0,
  is_active       TINYINT(1)   NOT NULL DEFAULT 1,
  created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_login      TIMESTAMP    NULL DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email),
  UNIQUE KEY uq_users_username (username),
  KEY idx_users_xp (total_xp DESC),
  KEY idx_users_points (total_points DESC),
  KEY idx_users_created (created_at)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
--  2. GAMES  (catalogue - seeded below)
-- ---------------------------------------------------------------------------
CREATE TABLE games (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  code            VARCHAR(24)  NOT NULL,
  title           VARCHAR(60)  NOT NULL,
  slug            VARCHAR(60)  NOT NULL,
  description     VARCHAR(255) NOT NULL,
  category        VARCHAR(30)  NOT NULL,
  difficulty      ENUM('Easy','Medium','Hard') NOT NULL DEFAULT 'Medium',
  thumbnail       VARCHAR(80)  NOT NULL DEFAULT '',
  controls        VARCHAR(255) NOT NULL DEFAULT '',
  -- server-side anti-cheat limits
  max_score       INT UNSIGNED NOT NULL DEFAULT 1000000,
  min_duration    SMALLINT UNSIGNED NOT NULL DEFAULT 10,   -- seconds a session must last
  xp_rate         DECIMAL(4,2) NOT NULL DEFAULT 0.10,      -- xp = floor(score * xp_rate)
  xp_cap          SMALLINT UNSIGNED NOT NULL DEFAULT 150,  -- max xp per session
  is_active       TINYINT(1)   NOT NULL DEFAULT 1,
  plays_count     INT UNSIGNED NOT NULL DEFAULT 0,
  created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_games_code (code),
  UNIQUE KEY uq_games_slug (slug),
  KEY idx_games_category (category),
  KEY idx_games_plays (plays_count DESC)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
--  3. GAME SESSIONS  (created when a player presses Start -> validated on submit)
-- ---------------------------------------------------------------------------
CREATE TABLE game_sessions (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id      INT UNSIGNED NOT NULL,
  game_id      INT UNSIGNED NOT NULL,
  token        CHAR(36)     NOT NULL,             -- uuid4 handed to the browser
  client_score INT UNSIGNED NOT NULL DEFAULT 0,   -- last score reported (audit)
  status       ENUM('active','completed','expired','rejected') NOT NULL DEFAULT 'active',
  started_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ended_at     TIMESTAMP    NULL DEFAULT NULL,
  ip_hash      VARCHAR(64)  NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_session_token (token),
  KEY idx_sessions_user (user_id, status),
  KEY idx_sessions_game (game_id, started_at),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id)   ON DELETE CASCADE,
  CONSTRAINT fk_sessions_game FOREIGN KEY (game_id) REFERENCES games(id)   ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
--  4. SCORES  (append-only, verified records only -> leaderboard source of truth)
-- ---------------------------------------------------------------------------
CREATE TABLE scores (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id      INT UNSIGNED NOT NULL,
  game_id      INT UNSIGNED NOT NULL,
  session_id   BIGINT UNSIGNED NULL,
  score        INT UNSIGNED NOT NULL,
  xp_earned    INT UNSIGNED NOT NULL DEFAULT 0,
  is_verified  TINYINT(1)   NOT NULL DEFAULT 1,
  created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  day_key      DATE         NOT NULL DEFAULT (CURRENT_DATE),
  PRIMARY KEY (id),
  KEY idx_scores_game_score (game_id, score DESC),
  KEY idx_scores_user (user_id, created_at),
  KEY idx_scores_day (day_key),
  KEY idx_scores_leaderboard (game_id, score DESC, created_at),
  CONSTRAINT fk_scores_user    FOREIGN KEY (user_id)    REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_scores_game    FOREIGN KEY (game_id)    REFERENCES games(id) ON DELETE CASCADE,
  CONSTRAINT fk_scores_session FOREIGN KEY (session_id) REFERENCES game_sessions(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
--  5. PLAYER STATISTICS  (per user, per game rollup)
-- ---------------------------------------------------------------------------
CREATE TABLE player_statistics (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id      INT UNSIGNED NOT NULL,
  game_id      INT UNSIGNED NOT NULL,
  games_played INT UNSIGNED NOT NULL DEFAULT 0,
  best_score   INT UNSIGNED NOT NULL DEFAULT 0,
  total_score  BIGINT UNSIGNED NOT NULL DEFAULT 0,
  wins         INT UNSIGNED NOT NULL DEFAULT 0,
  losses       INT UNSIGNED NOT NULL DEFAULT 0,
  draws        INT UNSIGNED NOT NULL DEFAULT 0,
  last_played  TIMESTAMP    NULL DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_stats_user_game (user_id, game_id),
  KEY idx_stats_best (game_id, best_score DESC),
  CONSTRAINT fk_stats_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_stats_game FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
--  6. ACHIEVEMENTS  (catalogue)
-- ---------------------------------------------------------------------------
CREATE TABLE achievements (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  code            VARCHAR(40)  NOT NULL,
  name            VARCHAR(60)  NOT NULL,
  description     VARCHAR(160) NOT NULL,
  icon            VARCHAR(12)  NOT NULL DEFAULT '🏆',
  tier            ENUM('Bronze','Silver','Gold','Legendary') NOT NULL DEFAULT 'Bronze',
  condition_type  VARCHAR(32)  NOT NULL,   -- games_played|wins|best_score|game_best|level|challenges|distinct_games
  condition_value INT UNSIGNED NOT NULL,
  condition_game  INT UNSIGNED NULL,
  xp_reward       INT UNSIGNED NOT NULL DEFAULT 50,
  sort_order      SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uq_ach_code (code),
  KEY idx_ach_type (condition_type),
  CONSTRAINT fk_ach_game FOREIGN KEY (condition_game) REFERENCES games(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
--  7. USER ACHIEVEMENTS
-- ---------------------------------------------------------------------------
CREATE TABLE user_achievements (
  id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id        INT UNSIGNED NOT NULL,
  achievement_id INT UNSIGNED NOT NULL,
  unlocked_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_user_ach (user_id, achievement_id),
  KEY idx_ach_unlocked (achievement_id, unlocked_at),
  CONSTRAINT fk_ua_user FOREIGN KEY (user_id)        REFERENCES users(id)        ON DELETE CASCADE,
  CONSTRAINT fk_ua_ach  FOREIGN KEY (achievement_id) REFERENCES achievements(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
--  8. DAILY CHALLENGES  (templates - one row per challenge type)
-- ---------------------------------------------------------------------------
CREATE TABLE daily_challenges (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  code           VARCHAR(40)  NOT NULL,
  name           VARCHAR(60)  NOT NULL,
  description    VARCHAR(160) NOT NULL,
  icon           VARCHAR(12)  NOT NULL DEFAULT '🎯',
  challenge_type VARCHAR(32)  NOT NULL,  -- games_played|wins|beat_best|memory_complete|session_score
  target_value   INT UNSIGNED NOT NULL DEFAULT 1,
  xp_reward      INT UNSIGNED NOT NULL DEFAULT 100,
  is_active      TINYINT(1)   NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_dc_code (code)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
--  9. USER CHALLENGES  (per user, per day progress)
-- ---------------------------------------------------------------------------
CREATE TABLE user_challenges (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id       INT UNSIGNED NOT NULL,
  challenge_id  INT UNSIGNED NOT NULL,
  challenge_date DATE        NOT NULL,
  progress      INT UNSIGNED NOT NULL DEFAULT 0,
  target_value  INT UNSIGNED NOT NULL DEFAULT 1,
  completed     TINYINT(1)   NOT NULL DEFAULT 0,
  completed_at  TIMESTAMP    NULL DEFAULT NULL,
  xp_awarded    INT UNSIGNED NOT NULL DEFAULT 0,
  updated_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_user_challenge_day (user_id, challenge_id, challenge_date),
  KEY idx_uc_date (challenge_date, completed),
  CONSTRAINT fk_uc_user FOREIGN KEY (user_id)       REFERENCES users(id)            ON DELETE CASCADE,
  CONSTRAINT fk_uc_chal FOREIGN KEY (challenge_id)  REFERENCES daily_challenges(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
-- 10. PLAYER SETTINGS
-- ---------------------------------------------------------------------------
CREATE TABLE player_settings (
  user_id       INT UNSIGNED NOT NULL,
  music_enabled TINYINT(1)   NOT NULL DEFAULT 1,
  sfx_enabled   TINYINT(1)   NOT NULL DEFAULT 1,
  master_volume DECIMAL(3,2) NOT NULL DEFAULT 0.80,
  music_volume  DECIMAL(3,2) NOT NULL DEFAULT 0.45,
  sfx_volume    DECIMAL(3,2) NOT NULL DEFAULT 0.90,
  theme         VARCHAR(20)  NOT NULL DEFAULT 'neon',
  reduced_motion TINYINT(1)  NOT NULL DEFAULT 0,
  updated_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id),
  CONSTRAINT fk_settings_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ===========================================================================
--  SEED DATA
-- ===========================================================================
INSERT INTO games (id, code, title, slug, description, category, difficulty, thumbnail, controls,
                   max_score, min_duration, xp_rate, xp_cap) VALUES
(1,'snake','Neon Snake','snake','Eat the glowing orbs, grow your tail, and never crash into yourself or the walls.','Arcade','Easy','snake.svg','Arrow keys / WASD / swipe',100000,15,0.10,150),
(2,'tictactoe','Tic Tac Toe','tictactoe','Classic 3x3 grid. Outsmart the machine or challenge a friend on one screen.','Strategy','Easy','tictactoe.svg','Click / tap a cell',300,10,0.60,120),
(3,'memory','Memory Match','memory','Flip the cards and find every identical pair before the clock runs out.','Puzzle','Medium','memory.svg','Click / tap two cards',5000,10,0.30,150),
(4,'shooter','Space Shooter','shooter','Pilot the Starfighter through waves of hostile drones. Do not run out of hull.','Action','Hard','shooter.svg','Arrow keys / WASD, Space to fire',100000,15,0.08,150),
(5,'rps','Rock Paper Scissors','rps','Best-of-10 duels against an adaptive computer opponent.','Casual','Easy','rps.svg','Click rock, paper or scissors',1000,10,0.50,120),
(6,'brickbreaker','Brick Breaker','brickbreaker','Smash every brick across multiple levels with a limited ball supply.','Arcade','Medium','brickbreaker.svg','Arrow keys / mouse to move paddle',100000,15,0.10,150);

INSERT INTO achievements (code, name, description, icon, tier, condition_type, condition_value, condition_game, xp_reward, sort_order) VALUES
('first_game','First Game','Play your very first game on GameVerse.','🎮','Bronze','games_played',1,NULL,50,10),
('first_victory','First Victory','Win your first match.','⚔️','Bronze','wins',1,NULL,75,20),
('high_scorer','High Scorer','Score 1,000 points or more in a single run.','🌟','Silver','best_score',1000,NULL,100,30),
('game_explorer','Game Explorer','Play four different GameVerse titles.','🧭','Silver','distinct_games',4,NULL,150,40),
('ten_games','Arcade Regular','Complete 10 games on GameVerse.','🕹️','Silver','games_played',10,NULL,120,50),
('memory_master','Memory Master','Score 1,500+ in Memory Match.','🧠','Silver','game_best',1500,3,150,60),
('snake_champion','Snake Champion','Score 500+ in Neon Snake.','🐍','Silver','game_best',500,1,150,70),
('sharp_shooter','Sharp Shooter','Score 3,000+ in Space Shooter.','🚀','Gold','game_best',3000,4,175,80),
('brick_master','Brick Master','Score 3,000+ in Brick Breaker.','🧱','Gold','game_best',3000,6,175,90),
('daily_devotee','Daily Devotee','Complete 3 daily challenges.','📅','Bronze','challenges',3,NULL,200,100),
('arcade_legend','Arcade Legend','Reach Level 6 - Master rank.','👑','Legendary','level',6,NULL,500,110);

INSERT INTO daily_challenges (code, name, description, icon, challenge_type, target_value, xp_reward) VALUES
('play_three','Play Three','Complete 3 games today.','🎮','games_played',3,100),
('beat_best','Beat Your Best','Beat your previous best score in any game today.','📈','beat_best',1,150),
('win_two','Double Victory','Win 2 matches today.','🏆','wins',2,125),
('memory_challenge','Memory Challenge','Complete a Memory Match today.','🧠','memory_complete',1,100),
('point_hunter','Point Hunter','Bank 500 points in a single session today.','💰','session_score',500,75);

-- ===========================================================================
--  VIEWS
-- ===========================================================================
CREATE OR REPLACE VIEW v_leaderboard_overall AS
SELECT u.id            AS user_id,
       u.username,
       u.avatar,
       u.title,
       u.total_xp,
       u.total_points,
       u.games_played,
       u.wins,
       COALESCE(s.games_count,0)          AS verified_games,
       COALESCE(s.best_overall,0)         AS best_score,
       RANK() OVER (ORDER BY u.total_points DESC, u.total_xp DESC) AS ranking
FROM users u
LEFT JOIN (SELECT user_id,
                  COUNT(*)                AS games_count,
                  MAX(score)              AS best_overall
           FROM scores WHERE is_verified = 1 GROUP BY user_id) s
       ON s.user_id = u.id
WHERE u.is_active = 1;

CREATE OR REPLACE VIEW v_leaderboard_game AS
SELECT g.id          AS game_id,
       g.title       AS game_title,
       g.slug        AS game_slug,
       u.id          AS user_id,
       u.username,
       u.avatar,
       MAX(sc.score) AS best_score,
       COUNT(*)      AS runs,
       RANK() OVER (PARTITION BY g.id ORDER BY MAX(sc.score) DESC, MIN(sc.created_at)) AS ranking
FROM scores sc
JOIN users u ON u.id = sc.user_id
JOIN games g ON g.id = sc.game_id
WHERE sc.is_verified = 1 AND u.is_active = 1
GROUP BY g.id, g.title, g.slug, u.id, u.username, u.avatar;

CREATE OR REPLACE VIEW v_player_game_stats AS
SELECT u.id AS user_id, u.username, g.title AS game_title,
       ps.games_played, ps.best_score, ps.total_score, ps.wins, ps.losses, ps.draws, ps.last_played
FROM player_statistics ps
JOIN users u ON u.id = ps.user_id
JOIN games g ON g.id = ps.game_id;

-- ===========================================================================
--  STORED PROCEDURES
-- ===========================================================================
DELIMITER $$

-- Record a verified score, update rollups and award XP in one transaction.
CREATE PROCEDURE sp_record_score (
  IN p_user_id   INT UNSIGNED,
  IN p_game_id   INT UNSIGNED,
  IN p_score     INT UNSIGNED,
  IN p_session   BIGINT UNSIGNED,
  IN p_result    VARCHAR(16)      -- 'win' | 'loss' | 'draw' | 'complete'
)
proc: BEGIN
  DECLARE v_rate DECIMAL(4,2);
  DECLARE v_cap  INT UNSIGNED;
  DECLARE v_xp   INT UNSIGNED;
  DECLARE v_prev_best INT UNSIGNED DEFAULT 0;

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;

  SELECT xp_rate, xp_cap INTO v_rate, v_cap FROM games WHERE id = p_game_id AND is_active = 1;
  IF v_rate IS NULL THEN
    ROLLBACK;
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Unknown or inactive game';
  END IF;

  SELECT COALESCE(best_score,0) INTO v_prev_best
    FROM player_statistics WHERE user_id = p_user_id AND game_id = p_game_id;

  SET v_xp = LEAST(FLOOR(p_score * v_rate), v_cap);
  IF p_score > v_prev_best AND v_prev_best > 0 THEN SET v_xp = v_xp + 25; END IF;
  IF p_result = 'win' THEN SET v_xp = v_xp + 20; END IF;

  INSERT INTO scores (user_id, game_id, session_id, score, xp_earned, is_verified)
  VALUES (p_user_id, p_game_id, p_session, p_score, v_xp, 1);

  -- trigger trg_scores_after_insert maintains player_statistics + user totals
  IF p_result = 'win'   THEN UPDATE users SET wins = wins + 1 WHERE id = p_user_id; END IF;
  IF p_result = 'draw'  THEN UPDATE player_statistics SET draws = draws + 1
                              WHERE user_id = p_user_id AND game_id = p_game_id; END IF;
  IF p_result = 'loss'  THEN UPDATE player_statistics SET losses = losses + 1
                              WHERE user_id = p_user_id AND game_id = p_game_id; END IF;

  IF p_session IS NOT NULL THEN
    UPDATE game_sessions
       SET status = 'completed', ended_at = NOW(), client_score = p_score
     WHERE id = p_session AND user_id = p_user_id AND status = 'active';
  END IF;

  UPDATE games SET plays_count = plays_count + 1 WHERE id = p_game_id;

  COMMIT;
  SELECT v_xp AS xp_earned, v_prev_best AS previous_best;
END$$

-- Unlock an achievement exactly once for a user.
CREATE PROCEDURE sp_unlock_achievement (
  IN p_user_id INT UNSIGNED,
  IN p_ach_id  INT UNSIGNED
)
BEGIN
  DECLARE v_exists INT DEFAULT 0;
  DECLARE v_reward INT DEFAULT 0;

  SELECT COUNT(*) INTO v_exists FROM user_achievements
   WHERE user_id = p_user_id AND achievement_id = p_ach_id;

  IF v_exists = 0 THEN
    INSERT INTO user_achievements (user_id, achievement_id) VALUES (p_user_id, p_ach_id);
    SELECT xp_reward INTO v_reward FROM achievements WHERE id = p_ach_id;
    UPDATE users SET total_xp = total_xp + v_reward WHERE id = p_user_id;
  END IF;
END$$

-- Return the top N players for the global leaderboard.
CREATE PROCEDURE sp_get_leaderboard (IN p_limit INT)
BEGIN
  SELECT ranking, user_id, username, avatar, title, total_xp, total_points,
         games_played, wins, verified_games, best_score
    FROM v_leaderboard_overall
   ORDER BY ranking
   LIMIT p_limit;
END$$

-- Maintenance helper: record a score with a historical timestamp.
-- Temporarily raises the immutability guard for THIS connection only, then
-- re-arms it. Used exclusively by tools/seed_demo.py.
CREATE PROCEDURE sp_seed_score (
  IN p_user_id   INT UNSIGNED,
  IN p_game_id   INT UNSIGNED,
  IN p_score     INT UNSIGNED,
  IN p_result    VARCHAR(16),
  IN p_when      TIMESTAMP
)
BEGIN
  SET @gv_allow_score_update = 1;
  CALL sp_record_score(p_user_id, p_game_id, p_score, NULL, p_result);
  UPDATE scores
     SET created_at = p_when, day_key = DATE(p_when)
   WHERE id = LAST_INSERT_ID();
  SET @gv_allow_score_update = NULL;
END$$

DELIMITER ;

-- ===========================================================================
--  TRIGGERS
-- ===========================================================================
DELIMITER $$

-- Keep player_statistics / user totals in sync whenever a verified score lands.
CREATE TRIGGER trg_scores_after_insert AFTER INSERT ON scores
FOR EACH ROW
BEGIN
  INSERT INTO player_statistics (user_id, game_id, games_played, best_score, total_score, last_played)
  VALUES (NEW.user_id, NEW.game_id, 1, NEW.score, NEW.score, NOW())
  ON DUPLICATE KEY UPDATE
    games_played = games_played + 1,
    total_score  = total_score + NEW.score,
    best_score   = GREATEST(best_score, NEW.score),
    last_played  = NOW();

  UPDATE users
     SET total_points = total_points + NEW.score,
         total_xp     = total_xp + NEW.xp_earned,
         games_played = games_played + 1
   WHERE id = NEW.user_id;
END$$

-- Achievement unlocks always grant their XP exactly once (uq_user_ach guards this).
CREATE TRIGGER trg_user_achievements_after_insert AFTER INSERT ON user_achievements
FOR EACH ROW
BEGIN
  UPDATE users
     SET total_xp = total_xp + COALESCE((SELECT xp_reward FROM achievements
                                          WHERE id = NEW.achievement_id), 0)
   WHERE id = NEW.user_id;
END$$

-- Scores are immutable audit records: no UPDATE, no DELETE.
-- A connection may set @gv_allow_score_update = 1 for controlled maintenance
-- (see sp_seed_score); every other writer is rejected.
CREATE TRIGGER trg_scores_no_update BEFORE UPDATE ON scores
FOR EACH ROW
BEGIN
  IF @gv_allow_score_update IS NULL OR @gv_allow_score_update <> 1 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Score records are immutable';
  END IF;
END$$

CREATE TRIGGER trg_scores_no_delete BEFORE DELETE ON scores
FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Score records are immutable';
END$$

DELIMITER ;

-- ===========================================================================
--  USEFUL ANALYTICAL QUERIES (kept here as reference / for reports)
-- ===========================================================================
-- 1) Global top 10
--    SELECT ranking, username, total_points, total_xp, games_played
--      FROM v_leaderboard_overall ORDER BY ranking LIMIT 10;
--
-- 2) Best score per game per player
--    SELECT game_title, username, best_score, runs
--      FROM v_leaderboard_game WHERE game_id = 1 ORDER BY ranking LIMIT 10;
--
-- 3) Average score by game (aggregate + GROUP BY)
--    SELECT g.title, COUNT(*) runs, ROUND(AVG(s.score)) avg_score, MAX(s.score) top_score
--      FROM scores s JOIN games g ON g.id = s.game_id
--     GROUP BY g.title ORDER BY avg_score DESC;
--
-- 4) Players who never finished a daily challenge
--    SELECT u.username FROM users u
--     LEFT JOIN user_challenges uc ON uc.user_id = u.id AND uc.completed = 1
--     WHERE uc.id IS NULL;
--
-- 5) Unlocked achievements with JOIN + GROUP BY
--    SELECT a.name, COUNT(*) unlocked FROM user_achievements ua
--      JOIN achievements a ON a.id = ua.achievement_id
--     GROUP BY a.name ORDER BY unlocked DESC;
--
-- 6) Daily active players
--    SELECT day_key, COUNT(DISTINCT user_id) dau FROM scores GROUP BY day_key;
