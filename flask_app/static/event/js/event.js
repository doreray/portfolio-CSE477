const start = new Date(START);
const end = new Date(END);

const socket = io();

// Global object to track state
let collectiveAvailability = {};

// Generate dates
function getDates(start, end) {
  const dates = [];
  let current = new Date(start);

  while (current <= end) {
    dates.push(new Date(current));
    current.setDate(current.getDate() + 1);
  }
  return dates;
}

// Generate time slots (30 min)
function getTimeSlots(start, end) {
  const slots = [];

  // Create a base time (arbitrary same day)
  let current = new Date(start);
  current.setSeconds(0);
  current.setMilliseconds(0);

  // Normalize to start time
  current.setHours(start.getHours(), start.getMinutes());

  const endTime = new Date(start);
  endTime.setHours(end.getHours(), end.getMinutes());

  while (current <= endTime) {
    const h = String(current.getHours()).padStart(2, "0");
    const m = String(current.getMinutes()).padStart(2, "0");

    slots.push(`${h}:${m}`);

    current = new Date(current.getTime() + 30 * 60 * 1000);
  }

  return slots;
}

// When loading or receiving an update
function updateCollectiveState(eventData) {
    const key = `${eventData.date}_${eventData.time}`;
    if (!collectiveAvailability[key]) collectiveAvailability[key] = {};
    
    if (eventData.status === null) {
        delete collectiveAvailability[key][eventData.user];
    } else {
        collectiveAvailability[key][eventData.user] = eventData.status;
    }

    if (Object.keys(collectiveAvailability[key]).length === 0) {
        delete collectiveAvailability[key];
    }

    renderHeatmapCell(eventData.date, eventData.time);

    renderBestTime();
}

// Render the heatmap cell based on collective availability
function renderHeatmapCell(date, time) {
    const key = `${date}_${time}`;
    const statuses = Object.values(collectiveAvailability[key] || {});
    
    const cell = document.querySelector(`[data-date="${date}"][data-time="${time}"]`);
    if (!cell) return;

    const availableCount = statuses.filter(s => s === 'available').length;
    const maybeCount = statuses.filter(s => s === 'maybe').length;
    
    // Reset classes
    cell.classList.remove('heat-available-1', 'heat-available-2', 'heat-available-3', 'heat-maybe', 'heat-unavailable');

    if (availableCount > 0) {
        // Apply intensity classes
        if (availableCount === 1) cell.classList.add('heat-available-1');
        else if (availableCount === 2) cell.classList.add('heat-available-2');
        else cell.classList.add('heat-available-3');
    } else if (maybeCount > 0) {
        cell.classList.add('heat-maybe');
    } else if (statuses.length > 0) {
        cell.classList.add('heat-unavailable');
    }
}

function loadExistingAvailability() {
    fetch(`/event/${EVENT_ID}/availability`)
        .then(response => response.json())
        .then(data => {
            data.forEach(entry => {
                // Find the cell matching the date and time
                const formatTime = (timeStr) => {
                    const [h, m] = timeStr.split(":");
                    return `${h.padStart(2, "0")}:${m}`;
                };
                const formatDate = (dateStr) => new Date(dateStr).toISOString().split("T")[0];
                const selector = `[data-date="${formatDate(entry.date)}"][data-time="${formatTime(entry.time)}"]`;
                const cell = document.querySelector(selector);
                
                if (cell) {
                    // Only apply if it's the current user's entry
                    if (entry.email === CURRENT_USER_EMAIL) {
                        cell.classList.add(entry.status);
                    }
                }

                updateCollectiveState({
                    date: formatDate(entry.date),
                    time: formatTime(entry.time),
                    user: entry.email,
                    status: entry.status
                });
            });
        })
        .catch(err => console.error("Error loading availability:", err));
}

function computeBestTime(){
    const slots = Object.entries(collectiveAvailability);

    if (slots.length === 0) {
        return null;
    }

    let bestSlot = null;
    let anyAvailableExists = false;

    slots.forEach(([key, users]) => {
        const availableCount = Object.values(users).filter(s => s === 'available').length;
        const unavailableCount = Object.values(users).filter(s => s === 'unavailable').length;
        const maybeCount = Object.values(users).filter(s => s === 'maybe').length;

        if (availableCount > 0) anyAvailableExists = true;

        const [date, time] = key.split("_");

        const slotData = {
            date,
            time,
            availableCount,
            unavailableCount
        };

        if (!bestSlot) {
            bestSlot = slotData;
            return;
        }

        //Check each priority rule
        //Highest available count
        if (slotData.availableCount > bestSlot.availableCount) {
            bestSlot = slotData;
        }
        // If tie, lowest unavailable count
        else if (slotData.availableCount === bestSlot.availableCount) {
            if (slotData.unavailableCount < bestSlot.unavailableCount) {
                bestSlot = slotData;
        }
            // If still tie, earliest time
            else if (slotData.unavailableCount === bestSlot.unavailableCount) {
                const slotDateTime = new Date(`${slotData.date}T${slotData.time}:00`);
                const bestSlotDateTime = new Date(`${bestSlot.date}T${bestSlot.time}:00`);
                if (slotDateTime < bestSlotDateTime) {
                    bestSlot = slotData;
                }
            }
        }
    });
    return {bestSlot, anyAvailableExists};
}

// Get earliest slot in case there's no available
function getEarliestEventSlot() {
    const dates = getDates(start, end);
    const times = getTimeSlots(start, end);

    // earliest = first date + first time
    return {
        date: dates[0].toISOString().split("T")[0],
        time: times[0]
    };
}

function renderBestTime(){
    const container = document.querySelector(".event-best-time-content");
    const result = computeBestTime();
    const totalInvitees = getTotalParticipants();

    // If there's no data
    if (!result) {
        container.innerHTML = `
            <div class="best-time-empty">
                <p class="best-time-title">No availability data yet</p>
                <p class="best-time-subtitle">Waiting for responses</p>
                <p class="best-time-no-response">Be the first to add your availability</p>
                <p class="best-time-edge-case"> The best time to meet will be calculated and shown here</p>
                <p class="best-time-footer">Use the grid below</p>
            </div>
        `;
        return;
    }

    let slotToUse = result.bestSlot;

    if (!result.anyAvailableExists){
        slotToUse = getEarliestEventSlot();
    }

    // Best time exists
    const startDate = new Date(`${slotToUse.date}T${slotToUse.time}:00`);
    const endDate = new Date(startDate.getTime() + 30 * 60000);

    const stats = collectiveAvailability[`${slotToUse.date}_${slotToUse.time}`] || {};

    const available = Object.values(stats).filter(s => s === "available").length;
    const maybe = Object.values(stats).filter(s => s === "maybe").length;
    const unavailable = Object.values(stats).filter(s => s === "unavailable").length;

    const noResponse = totalInvitees - available - maybe - unavailable;

    const dateStr = startDate.toLocaleDateString(undefined, {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric"
    });

    const timeStr =
        startDate.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", hour12: true }) +
        " – " +
        endDate.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", hour12: true });

    if (available > 0){
    container.innerHTML = `
        <div class="best-time-result">
            <div class="best-time-title">${dateStr}</div>
            <div class="best-time-subtitle">${timeStr}</div>

            <div class="best-time-stats">
                <p class="best-time-available">Available: ${available}</p>
                <p class="best-time-maybe">Maybe: ${maybe}</p>
                <p class="best-time-unavailable">Unavailable: ${unavailable}</p>
                <p class="best-time-no-response">No Response: ${noResponse}</p>
            </div>
            <p class="best-time-edge-case">Great news! Looks like most people are available at this time!</p>
            <p class="best-time-footer">Total Invitees: ${totalInvitees}</p>
        </div>
    `;
    } else {
    container.innerHTML = `
        <div class="best-time-result">
            <div class="best-time-title">${dateStr}</div>
            <div class="best-time-subtitle">${timeStr}</div>

            <div class="best-time-stats">
                <p class="best-time-available">Available: ${available}</p>
                <p class="best-time-maybe">Maybe: ${maybe}</p>
                <p class="best-time-unavailable">Unavailable: ${unavailable}</p>
                <p class="best-time-no-response">No Response: ${noResponse}</p>
            </div>
            <p class="best-time-edge-case">It looks like no one is currently available</p>
            <p class="best-time-footer">Total Invitees: ${totalInvitees}</p>
        </div>
    `;
    }
}

// Get the total number of participants
function getTotalParticipants() {
    return PARTICIPANT_COUNT;
}

document.addEventListener("DOMContentLoaded", () => {
    renderBestTime();
});

// Grid generation
document.addEventListener("DOMContentLoaded", () => {
  const dates = getDates(start, end);
  const times = getTimeSlots(start, end);

  const grid = document.getElementById("event-availability-grid");

  // Set columns dynamically
  grid.style.gridTemplateColumns = `40px repeat(${dates.length}, 40px)`;

  // --- Top-left empty corner ---
  const corner = document.createElement("div");
  corner.className = "grid-corner";
  grid.appendChild(corner);

  // --- Date headers ---
  dates.forEach((date) => {
    const d = document.createElement("div");
    d.className = "grid-date";

    const options = { weekday: "short", month: "numeric", day: "numeric" };
    d.innerText = date.toLocaleDateString(undefined, options);

    grid.appendChild(d);
  });

  // --- Rows ---
  times.forEach((time) => {
    // Time label (left column)
    const t = document.createElement("div");
    t.className = "grid-time";
    // Convert "HH:MM" to 12-hour format with AM/PM
    const [hour, minute] = time.split(":");

    const dateObj = new Date();
    dateObj.setHours(parseInt(hour), parseInt(minute));

    t.innerText = dateObj.toLocaleTimeString([], {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
    grid.appendChild(t);

    // Cells
    dates.forEach((date) => {
      const cell = document.createElement("div");
      cell.className = "availability-slot";

      cell.dataset.date = date.toISOString().split("T")[0];
      cell.dataset.time = time;

      grid.appendChild(cell);
    });
  });
});

// Load existing availability on page load
document.addEventListener("DOMContentLoaded", () => {
        loadExistingAvailability();
    });

// Availability selection logic
document.addEventListener("DOMContentLoaded", () => {
    let isDragging = false;
    let hasDragged = false;

  // Availability modes
  const AvailabilityMode = Object.freeze({
    AVAILABLE: "available",
    MAYBE: "maybe",
    UNAVAILABLE: "unavailable",
    NONE: null,
  });

  let currentMode = AvailabilityMode.NONE;

  function applyAvailabilityUI(cell, status) {
    cell.classList.remove("available", "maybe", "unavailable");
    if (status) cell.classList.add(status);
  }

  function applyAvailability(cell) {
    applyAvailabilityUI(cell, currentMode);

    socket.emit("update_availability", {
      event_id: EVENT_ID,
      date: cell.dataset.date,
      time: cell.dataset.time + ":00",
      status: currentMode,
    });
  }

  // Mode selection
  function updateMode(mode) {
    if (currentMode === mode) {
        currentMode = AvailabilityMode.NONE;
        // Reset button highlights
        document.getElementById("select-available").classList.remove("selected");
        document.getElementById("select-maybe").classList.remove("selected");
        document.getElementById("select-unavailable").classList.remove("selected");
        return;
    }
    currentMode = mode;

    // Reset all buttons
    document.getElementById("select-available").classList.remove("selected");
    document.getElementById("select-maybe").classList.remove("selected");
    document.getElementById("select-unavailable").classList.remove("selected");

    // Highlight selected button
    if (mode === AvailabilityMode.AVAILABLE) {
      document.getElementById("select-available").classList.add("selected");
    } else if (mode === AvailabilityMode.MAYBE) {
      document.getElementById("select-maybe").classList.add("selected");
    } else if (mode === AvailabilityMode.UNAVAILABLE) {
      document.getElementById("select-unavailable").classList.add("selected");
    }
  }

  // Listener for availability selection
  document
    .getElementById("select-available")
    .addEventListener("click", () => updateMode(AvailabilityMode.AVAILABLE));
  document
    .getElementById("select-maybe")
    .addEventListener("click", () => updateMode(AvailabilityMode.MAYBE));
  document
    .getElementById("select-unavailable")
    .addEventListener("click", () => updateMode(AvailabilityMode.UNAVAILABLE));

    // Drag logic
    document.getElementById("event-availability-grid").addEventListener("mousedown", (e) => {
        const cell = e.target;
        if (!cell.classList.contains("availability-slot")) return;

        isDragging = true;
        hasDragged = false;

        applyAvailability(cell);
    });

    document.addEventListener("mousemove", (e) => {
        if (!isDragging) return;

        const cell = e.target;
        if (!cell.classList.contains("availability-slot")) return;

        applyAvailability(cell);
        hasDragged = true;
    });

    document.addEventListener("mouseup", (e) => {
        isDragging = false;
    });

    // Single click logic (without dragging)
  document
    .getElementById("event-availability-grid")
    .addEventListener("click", (e) => {
    if (hasDragged) {
        hasDragged = false;
        return;
        }
      const cell = e.target;

      // Check if this is a slot cell and if a mode is selected
      if (!cell.classList.contains("availability-slot")) return;

      applyAvailability(cell);
    });

  socket.emit("join_event", {
    event_id: EVENT_ID,
  });

  // listen for updates from server
  socket.on("availability_updated", (data) => {
    const formatTime = (timeStr) => {
                    const [h, m] = timeStr.split(":");
                    return `${h.padStart(2, "0")}:${m}`;
                };
    const formatDate = (dateStr) => new Date(dateStr).toISOString().split("T")[0];    
    
    updateCollectiveState({
        date: formatDate(data.date),
        time: formatTime(data.time),
        user: data.user,
        status: data.status
    });

    if (data.user === CURRENT_USER_EMAIL) {
        const selector = `[data-date="${formatDate(data.date)}"][data-time="${formatTime(data.time)}"]`;
        const cell = document.querySelector(selector);
        if (cell) {
            cell.classList.remove("available", "maybe", "unavailable");
            if (data.status) cell.classList.add(data.status);
        }
    }
  });
});

