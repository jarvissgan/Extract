-- Planned purchases: something to buy in a given month, paid for partly from a savings goal
-- and the rest from that month's income. Same type-copying and InnoDB-only foreign key
-- approach as 005_savings.sql.
SET @user_id_type := (
  SELECT COLUMN_TYPE FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'user_id'
);
SET @users_innodb := (
  SELECT ENGINE = 'InnoDB' FROM information_schema.TABLES
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users'
);

SET @create_plan := CONCAT(
  'CREATE TABLE IF NOT EXISTS planned_purchase (',
  '  plan_uuid         CHAR(36)      NOT NULL,',
  '  user_id           ', @user_id_type, ' NOT NULL,',
  '  name              VARCHAR(255)  NOT NULL,',
  '  amount            DECIMAL(12,2) NOT NULL,',
  -- the month it is bought in, YYYY-MM
  '  plan_month        CHAR(7)       NOT NULL,',
  -- the savings goal some of it comes from, and how much
  '  goal_uuid         CHAR(36)      NULL,',
  '  from_savings      DECIMAL(12,2) NOT NULL DEFAULT 0,',
  '  category          VARCHAR(40)   NOT NULL DEFAULT ''shopping'',',
  '  note              VARCHAR(255)  NULL,',
  '  created_timestamp DATETIME      NOT NULL,',
  '  updated_timestamp DATETIME      NULL,',
  '  PRIMARY KEY (plan_uuid),',
  '  KEY idx_plan_user (user_id, plan_month)',
  IF(@users_innodb, ', CONSTRAINT fk_plan_user FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE', ''),
  ')'
);
PREPARE create_plan FROM @create_plan;
EXECUTE create_plan;
DEALLOCATE PREPARE create_plan;
