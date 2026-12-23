# Author: Prof. MM Ghassemi <ghassem3@msu.edu>
from datetime import datetime

from flask import current_app as app
from flask import render_template, redirect, request, session, url_for, copy_current_request_context
from flask_socketio import SocketIO, emit, join_room, leave_room, close_room, rooms, disconnect
from .utils.database.database  import database
from werkzeug.datastructures   import ImmutableMultiDict
from pprint import pprint
import json
import random
import functools
from . import socketio
db = database()

#######################################################################################
# AUTHENTICATION RELATED
#######################################################################################
def login_required(func):
    @functools.wraps(func)
    def secure_function(*args, **kwargs):
        if "email" not in session:
            return redirect(url_for("login", next=request.url))
        return func(*args, **kwargs)
    return secure_function

def getUser():
	return db.reversibleEncrypt('decrypt', session['email']) if 'email' in session else None

@app.route('/login')
def login():
	attemps = session.get('login_attempts', 0)
	return render_template('login.html', login_attempts=attemps)

@app.route('/logout')
def logout():
	session.pop('email', default=None)
	return redirect('/')

@app.route('/register')
def register():
	return render_template('register.html', user=getUser())

@app.route('/processlogin', methods = ["POST","GET"])
def processlogin():
	#Get the form data
	form_fields = request.form
	email = form_fields.get('email')
	password = form_fields.get('password')

	# Initialize login attempts if not already present
	if 'login_attempts' not in session:
		session['login_attempts'] = 0

	#Authenticate the user
	auth_result = db.authenticate(email, password)

	if auth_result['success'] == 1:
		session['email'] = db.reversibleEncrypt('encrypt', form_fields['email']) 
		session.pop('login_attempts', None)

		return json.dumps({
            "success": 1,
            "redirect": "/home"
        })
	else:
		#Add to number of attempts used
		session['login_attempts'] += 1
		return json.dumps({
            "success": 0,
            "attempts": session['login_attempts']
        })


@app.route('/processregister', methods=["POST"])
def processregister(): 
    #Get the form data
	form_fields = request.form
	email = form_fields.get('email')
	password = form_fields.get('password')

	result = db.createUser(email=email, password=password, role='guest')

	if result['success'] == 1:
		session['email'] = db.reversibleEncrypt('encrypt', form_fields['email'])
		return json.dumps({
            "success": 1,
            "redirect": "/home"
        })
	else:
		return json.dumps({
            "success": 0,
            "error": result['message']
        })

@app.route('/')
def root():
	return redirect('/home')

@app.route('/home')
def home():
	print(db.query('SELECT * FROM users'))
	return render_template('home.html', user=getUser())


@app.after_request
def add_header(r):
    r.headers["Cache-Control"] = "no-cache, no-store, must-revalidate, public, max-age=0"
    r.headers["Pragma"] = "no-cache"
    r.headers["Expires"] = "0"
    return r

@app.route('/createevent')
@login_required
def createevent():
	return render_template('createevent.html', user=getUser())

@app.route('/joinevent')
@login_required
def joinevent():
	events = db.getUserEvents(getUser())
	if len(events) > 0:
		creator = db.getUserEmail(events[0]['creator_id'])
	else:
		creator = None
	return render_template('joinevent.html', user=getUser(), events=events, creator=creator)

@app.route('/processcreateevent', methods=["POST"])
@login_required
def processcreateevent():
	form_fields = request.form
	event_name = form_fields.get('event-name')
	
	participant_emails = form_fields.get('participants').split(',')
	participant_emails = [email.strip() for email in participant_emails]

	# Combine date and time into datetime
	start_date = form_fields.get('start-date')
	start_time = form_fields.get('start-time')
	start_datetime = f"{start_date} {start_time}"

	end_date = form_fields.get('end-date')
	end_time = form_fields.get('end-time')
	end_datetime = f"{end_date} {end_time}"

	start_datetime_obj = datetime.strptime(start_datetime, "%Y-%m-%d %H:%M")
	end_datetime_obj = datetime.strptime(end_datetime, "%Y-%m-%d %H:%M")

	if start_datetime_obj < datetime.now() or end_datetime_obj < datetime.now():
		return json.dumps({
			"success": 0,
			"error": "Ope! The event cannot be scheduled in the past!"
		})

	if start_datetime_obj >= end_datetime_obj:
		return json.dumps({
			"success": 0,
			"error": "Ope! The event cannot end before it starts, silly!"
		})

	result = db.createEvent(creator_email=getUser(), event_name=event_name, start_datetime=start_datetime, end_datetime=end_datetime, participants=participant_emails)

	if (result['success'] == 1):
		return json.dumps({
			"success": 1,
			"redirect": "/event/{}".format(result['event_id'])
		})
	else:		
		return json.dumps({
			"success": 0,
			"error": "Failed to create event"
		})
	
@app.route('/event/<int:event_id>')
@login_required
def event(event_id):
	event_info = db.query("SELECT * FROM events WHERE event_id = %s", (event_id,))
	if len(event_info) == 0:
		return "Event not found", 404

	# Check if user is a participant
	participants = db.query("SELECT * FROM participations WHERE event_id = %s", (event_id,))
	participant_emails = [p['user_email'] for p in participants]
	if getUser() not in participant_emails:
		return "Access Denied", 403
	
	event_info = event_info[0]

	participants = db.query("SELECT * FROM participations WHERE event_id = %s", (event_id,))
	participants = [p['user_email'] for p in participants]

	return render_template('event.html', user=getUser(), event=event_info, participants=participants, participant_count=len(participants))

# Real time avaibility update route
#Join a room (event page)
@socketio.on('join_event')
def join_event(data):
	event_id = data['event_id']
	room = f"event_{event_id}"

	if not getUser():
		return

	join_room(room)

# Availability update
@socketio.on('update_availability')
def update_availability(data):
	user = getUser()

	#Find user id
	user_id = db.query("SELECT user_id FROM users WHERE email = %s", (user,))[0]['user_id']

	event_id = data['event_id']
	date = data['date']
	time = data['time']
	status = data['status']

	#Insert into availability database
	db.query("""
        INSERT INTO availability (event_id, user_id, date, time, availability_status)
        VALUES (%s, %s, %s, %s, %s)
        ON DUPLICATE KEY UPDATE availability_status = %s
    """, (event_id, user_id, date, time, status, status))

	#Send update info to all members in room
	emit('availability_updated', {'event_id': event_id, 'user': user, 'date': date, 'time': time, 'status': status}, room=f"event_{event_id}")

@app.route('/event/<int:event_id>/availability')
@login_required
def get_availability(event_id):
    rows = db.query("""
        SELECT a.date, a.time, a.availability_status, u.email
        FROM availability a
        JOIN users u ON a.user_id = u.user_id
        WHERE a.event_id = %s
    """, (event_id,))
	# convert non-serializable fields
    cleaned = []
    for r in rows:
        cleaned.append({
            "date": r["date"].isoformat(),
            "time": str(r["time"]),
            "status": r["availability_status"],
            "email": r["email"]
        })
    return json.dumps(cleaned)