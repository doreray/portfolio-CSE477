CREATE TABLE IF NOT EXISTS `availability` (
`availability_id` int(11) NOT NULL AUTO_INCREMENT COMMENT 'the id of this availability entry',
`event_id`        int(11) NOT NULL                   COMMENT 'the id of the event this availability entry belongs to',
`user_id`           int(11)      NOT NULL             COMMENT 'the id of the user this availability entry belongs to',
`date`         date NOT NULL                   COMMENT 'the date of this availability entry',
`time`         time NOT NULL                   COMMENT 'the time of this availability entry',
`availability_status` enum('available', 'maybe', 'unavailable') NULL COMMENT 'the availability status for this time slot',
PRIMARY KEY (`availability_id`),
UNIQUE KEY unique_user_slot (event_id, user_id, date, time),
FOREIGN KEY (`event_id`) REFERENCES `events`(`event_id`) ON DELETE CASCADE,
FOREIGN KEY (`user_id`) REFERENCES `users`(`user_id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=1 DEFAULT CHARSET=utf8mb4 COMMENT="Contains availability information for each user and time slot in an event";