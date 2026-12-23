from flask import session
import mysql.connector
import glob
import json
import csv
from io import StringIO
import itertools
import hashlib
import os
import cryptography
from cryptography.fernet import Fernet
import datetime
from math import pow

class database:

    def __init__(self, purge = False):

        # Grab information from the configuration file
        self.database       = 'db'
        self.host           = '127.0.0.1'
        self.user           = 'master'
        self.port           = 3306
        self.password       = 'master'
        self.tables         = ['users', 'events', 'participations', 'availability']

        # NEW IN HW 3-----------------------------------------------------------------
        self.encryption     =  {   'oneway': {'salt' : b'averysaltysailortookalongwalkoffashortbridge',
                                                 'n' : int(pow(2,5)),
                                                 'r' : 9,
                                                 'p' : 1
                                             },
                                'reversible': { 'key' : '7pK_fnSKIjZKuv_Gwc--sZEMKn2zc8VvD6zS96XcNHE='}
                                }
        #-----------------------------------------------------------------------------

    def query(self, query = "SELECT CURDATE()", parameters = None):

        cnx = mysql.connector.connect(host     = self.host,
                                      user     = self.user,
                                      password = self.password,
                                      port     = self.port,
                                      database = self.database,
                                      charset  = 'latin1'
                                     )


        if parameters is not None:
            cur = cnx.cursor(dictionary=True)
            cur.execute(query, parameters)
        else:
            cur = cnx.cursor(dictionary=True)
            cur.execute(query)

        # Fetch one result
        row = cur.fetchall()
        cnx.commit()

        if "INSERT" in query:
            cur.execute("SELECT LAST_INSERT_ID()")
            row = cur.fetchall()
            cnx.commit()
        cur.close()
        cnx.close()
        return row

    def about(self, nested=False):    
        query = """select concat(col.table_schema, '.', col.table_name) as 'table',
                          col.column_name                               as column_name,
                          col.column_key                                as is_key,
                          col.column_comment                            as column_comment,
                          kcu.referenced_column_name                    as fk_column_name,
                          kcu.referenced_table_name                     as fk_table_name
                    from information_schema.columns col
                    join information_schema.tables tab on col.table_schema = tab.table_schema and col.table_name = tab.table_name
                    left join information_schema.key_column_usage kcu on col.table_schema = kcu.table_schema
                                                                     and col.table_name = kcu.table_name
                                                                     and col.column_name = kcu.column_name
                                                                     and kcu.referenced_table_schema is not null
                    where col.table_schema not in('information_schema','sys', 'mysql', 'performance_schema')
                                              and tab.table_type = 'BASE TABLE'
                    order by col.table_schema, col.table_name, col.ordinal_position;"""
        results = self.query(query)
        if nested == False:
            return results

        table_info = {}
        for row in results:
            table_info[row['table']] = {} if table_info.get(row['table']) is None else table_info[row['table']]
            table_info[row['table']][row['column_name']] = {} if table_info.get(row['table']).get(row['column_name']) is None else table_info[row['table']][row['column_name']]
            table_info[row['table']][row['column_name']]['column_comment']     = row['column_comment']
            table_info[row['table']][row['column_name']]['fk_column_name']     = row['fk_column_name']
            table_info[row['table']][row['column_name']]['fk_table_name']      = row['fk_table_name']
            table_info[row['table']][row['column_name']]['is_key']             = row['is_key']
            table_info[row['table']][row['column_name']]['table']              = row['table']
        return table_info



    def createTables(self, purge=False, data_path = 'flask_app/database/'):
        # Drop tables if purge is True
        if purge:
            #Delete table in certain order to avoid foreign key issues
            tables = ['availability', 'participations', 'events', 'users']
            for table in tables:
                self.query(f"DROP TABLE IF EXISTS {table}")

        #Create tables
        sql_files = glob.glob(data_path + "create_tables/*.sql")

        #Sort files so foreign keys can be established correctly
        for file in sorted(sql_files):
            with open(file, 'r') as open_file:
                sql = open_file.read()
                self.query(sql)


    def insertRows(self, table='table', columns=['x','y'], parameters=[['v11','v12'],['v21','v22']]):
        #String of column names
        column_names_str = ",".join(columns)

        #Placeholder for data to be inserted (in form: "%s, %s, %s,...")
        placeholder_data_str = ",".join(["%s"] * len(columns))

        query = f"INSERT INTO {table} ({column_names_str}) VALUES ({placeholder_data_str})"
        
        for row in parameters:
            for i in range(len(row)):
                if columns[i] == 'start_date' or columns[i] == 'end_date':
                    if row[i] == 'NULL' or row[i] == '':
                        row[i] = None
                    else:
                        row[i] = datetime.datetime.strptime(row[i], '%Y-%m-%d').date()
            self.query(query, row)
            
    
 #######################################################################################
# AUTHENTICATION RELATED
#######################################################################################
    def createUser(self, email='me@email.com', password='password', role='user'):
        #Find to see if user already exists
        existing_user = self.query("SELECT * FROM users WHERE email = %s", (email,))
        if len(existing_user) > 0:
            return {'success': 0, 'message': 'User already exists'}
        
        encrypted_password = self.onewayEncrypt(password)
        self.insertRows('users', ['email', 'password', 'role'], [[email, encrypted_password, role]])

        return {'success': 1, 'message': 'User created successfully'}

    def authenticate(self, email='me@email.com', password='password'):
        stored_password = self.query("SELECT password FROM users WHERE email = %s", (email,))

        if len(stored_password) == 0:
            return {'success': 0, 'message': 'User not found'}
        
        stored_password = stored_password[0]['password']

        # The password is one-way encrypted, so we need to encrypt the provided password and compare
        provided_password = self.onewayEncrypt(password)
        if provided_password == stored_password:
            #Reset login attempts on successful login
            session['login_attempts'] = 0
            return {'success': 1, 'message': 'Authentication successful'}
        else:
            return {'success': 0, 'message': 'Invalid password'}

    def onewayEncrypt(self, string):
        encrypted_string = hashlib.scrypt(string.encode('utf-8'),
                                          salt = self.encryption['oneway']['salt'],
                                          n    = self.encryption['oneway']['n'],
                                          r    = self.encryption['oneway']['r'],
                                          p    = self.encryption['oneway']['p']
                                          ).hex()
        return encrypted_string


    def reversibleEncrypt(self, type, message):
        fernet = Fernet(self.encryption['reversible']['key'])
        
        if type == 'encrypt':
            message = fernet.encrypt(message.encode())
        elif type == 'decrypt':
            message = fernet.decrypt(message).decode()

        return message

#######################################################################################
# EVENT RELATED
#######################################################################################
    def createEvent(self, creator_email, event_name, start_datetime, end_datetime, participants):
        creator_results = self.query("SELECT user_id FROM users WHERE email = %s", (creator_email,))

        # Check if the list is empty before accessing index 0
        if not creator_results:
            return {'success': 0, 'message': f'Creator with email {creator_email} does not exist.'}
        
        creator = creator_results[0]

        result = self.query("""
            INSERT INTO events (creator_id, event_name, start_datetime, end_datetime)
            VALUES (%s, %s, %s, %s)
        """, (creator['user_id'], event_name, start_datetime, end_datetime))

        event_id = result[0]['LAST_INSERT_ID()']

        # Add creator as a participant in the event
        self.insertRows(
            'participations',
            ['event_id', 'user_id', 'user_email'],
            [[event_id, creator['user_id'], creator_email]]
        )

        # Add participants to the event
        for participant_email in participants:
            user = self.query("SELECT user_id FROM users WHERE email = %s", (participant_email,))

            if len(user) > 0:
                user_id = user[0]['user_id']
            else:
                user_id = None

            self.insertRows('participations', ['event_id', 'user_id', 'user_email'], [[event_id, user_id, participant_email]])

        return {'success': 1, 'message': 'Event created successfully', 'event_id': event_id}
    
    def getUserEvents(self, user_email):
        events = self.query("""
            SELECT *
            FROM events AS e
            INNER JOIN participations AS p ON e.event_id = p.event_id
            WHERE p.user_email = %s
        """, (user_email,))

        return events
    
    def getUserEmail(self, user_id):
        email = self.query("SELECT email FROM users WHERE user_id = %s", (user_id,))
        if len(email) == 0:
            return None
        return email[0]['email']