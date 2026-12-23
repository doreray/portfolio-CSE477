CREATE TABLE IF NOT EXISTS `events` (
`event_id`          int(11)         NOT NULL AUTO_INCREMENT COMMENT 'the id of this event',
`creator_id`        int(11)         NOT NULL                COMMENT 'the id of the user who created this event',
`event_name`        varchar(100)    NOT NULL                COMMENT 'the name of this event',
`start_datetime`    datetime        NOT NULL                COMMENT 'the start date and time of this event',
`end_datetime`      datetime        NOT NULL                COMMENT 'the end date and time of this event',
PRIMARY KEY (`event_id`),
FOREIGN KEY (`creator_id`) REFERENCES `users`(`user_id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=1 DEFAULT CHARSET=utf8mb4 COMMENT="Contains event information";