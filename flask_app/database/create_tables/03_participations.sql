CREATE TABLE IF NOT EXISTS `participations` (
`participation_id` int(11)         NOT NULL AUTO_INCREMENT  COMMENT 'the id of this participation',
`event_id`         int(11)         NOT NULL                 COMMENT 'the id of the event that this participation is associated with',
`user_id`          int(11)         NULL                     COMMENT 'the id of the user that is participating in this event',
`user_email`       varchar(100)    NOT NULL                 COMMENT 'the email of the user that is participating in this event',
PRIMARY KEY (`participation_id`),
FOREIGN KEY (`event_id`) REFERENCES `events`(`event_id`) ON DELETE CASCADE,
FOREIGN KEY (`user_id`) REFERENCES `users`(`user_id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=1 DEFAULT CHARSET=utf8mb4 COMMENT="Contains event participation information";