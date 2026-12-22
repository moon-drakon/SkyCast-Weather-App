/* ==========================================
   SKYCAST — WEATHER APPLICATION
   Weather API: Open-Meteo
========================================== */

const $ = (id) => document.getElementById(id);

let currentWeather = null;
let currentLocation = null;
let currentUnit = "celsius";
let chartData = null;
let latestRequestId = 0;

const weatherCodes = {
    0: ["Clear Sky", "☀️"],
    1: ["Mainly Clear", "🌤️"],
    2: ["Partly Cloudy", "⛅"],
    3: ["Overcast", "☁️"],
    45: ["Foggy", "🌫️"],
    48: ["Rime Fog", "🌫️"],
    51: ["Light Drizzle", "🌦️"],
    53: ["Drizzle", "🌦️"],
    55: ["Heavy Drizzle", "🌧️"],
    56: ["Freezing Drizzle", "🌧️"],
    57: ["Freezing Drizzle", "🌧️"],
    61: ["Light Rain", "🌦️"],
    63: ["Moderate Rain", "🌧️"],
    65: ["Heavy Rain", "🌧️"],
    66: ["Freezing Rain", "🌧️"],
    67: ["Freezing Rain", "🌧️"],
    71: ["Light Snow", "🌨️"],
    73: ["Snow", "❄️"],
    75: ["Heavy Snow", "❄️"],
    77: ["Snow Grains", "🌨️"],
    80: ["Rain Showers", "🌦️"],
    81: ["Rain Showers", "🌧️"],
    82: ["Heavy Showers", "⛈️"],
    85: ["Snow Showers", "🌨️"],
    86: ["Heavy Snow Showers", "❄️"],
    95: ["Thunderstorm", "⛈️"],
    96: ["Thunderstorm with Hail", "⛈️"],
    99: ["Heavy Thunderstorm", "⛈️"]
};

function weatherInfo(code) {
    return weatherCodes[code] || ["Unknown", "🌡️"];
}

/* ---------- WEATHER-BASED HERO BACKGROUND ---------- */

function applyWeatherBackground(code) {
    const hero = document.querySelector(".hero");

    if (!hero) return;

    const weatherClasses = [
        "weather-clear",
        "weather-cloudy",
        "weather-fog",
        "weather-rain",
        "weather-snow",
        "weather-thunder"
    ];

    hero.classList.remove(...weatherClasses);

    let weatherClass = "weather-clear";

    if (code === 0 || code === 1) {
        weatherClass = "weather-clear";
    } else if (code === 2 || code === 3) {
        weatherClass = "weather-cloudy";
    } else if (code === 45 || code === 48) {
        weatherClass = "weather-fog";
    } else if (
        (code >= 51 && code <= 67) ||
        (code >= 80 && code <= 82)
    ) {
        weatherClass = "weather-rain";
    } else if (
        (code >= 71 && code <= 77) ||
        (code >= 85 && code <= 86)
    ) {
        weatherClass = "weather-snow";
    } else if (code >= 95 && code <= 99) {
        weatherClass = "weather-thunder";
    }

    hero.classList.add(weatherClass);
}

/* ---------- DATE & FORMAT ---------- */

function formatTime(value) {
    if (!value) return "--:--";

    const date = new Date(value);

    return date.toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit"
    });
}

function formatDay(value, options = { weekday: "short" }) {
    return new Date(value + "T12:00:00").toLocaleDateString(
        "en-US",
        options
    );
}

function getCurrentHourIndex(data) {
    const currentHour = data.current.time.slice(0, 13);
    const index = data.hourly.time.findIndex(time => time.startsWith(currentHour));

    return Math.max(index, 0);
}

function displayTemp(value) {
    if (value === null || value === undefined || !Number.isFinite(Number(value))) {
        return "--°";
    }

    let temperature = Number(value);

    if (currentUnit === "fahrenheit") {
        temperature = (temperature * 9 / 5) + 32;
    }

    return `${Math.round(temperature)}°`;
}

function windSpeed(value) {
    return currentWeather?.current_units?.wind_speed_10m
        ? `${Math.round(value)} ${currentWeather.current_units.wind_speed_10m}`
        : `${Math.round(value)} km/h`;
}

/* ---------- THEME ---------- */

const themeBtn = $("themeBtn");

function applyTheme(isDark) {
    document.body.classList.toggle("dark", isDark);

    themeBtn.textContent = isDark ? "☀" : "☾";
    themeBtn.title = isDark ? "Switch to light mode" : "Switch to dark mode";
    themeBtn.setAttribute("aria-label", themeBtn.title);

    document.querySelector('meta[name="theme-color"]').content = isDark ? "#000000" : "#f4f7fc";

    if (chartData) {
        requestAnimationFrame(drawChart);
    }
}

const savedTheme = localStorage.getItem("skycast-theme");

applyTheme(
    savedTheme
        ? savedTheme === "dark"
        : window.matchMedia("(prefers-color-scheme: dark)").matches
);

themeBtn.addEventListener("click", () => {
    const isDark = !document.body.classList.contains("dark");

    applyTheme(isDark);
    localStorage.setItem("skycast-theme", isDark ? "dark" : "light");
});

/* ---------- TEMPERATURE UNIT ---------- */

function applyUnit(unit) {
    const isCelsius = unit !== "fahrenheit";
    const unitBtn = $("unitBtn");

    currentUnit = isCelsius ? "celsius" : "fahrenheit";

    unitBtn.textContent = isCelsius ? "°C" : "°F";
    unitBtn.title = isCelsius ? "Switch to Fahrenheit" : "Switch to Celsius";
    unitBtn.setAttribute("aria-label", unitBtn.title);

    localStorage.setItem("skycast-unit", currentUnit);

    if (currentWeather) {
        renderDashboard(currentWeather);
    }
}

applyUnit(localStorage.getItem("skycast-unit"));

$("unitBtn").addEventListener("click", () => {
    applyUnit(currentUnit === "celsius" ? "fahrenheit" : "celsius");
});

/* ---------- API REQUESTS ---------- */

async function fetchJson(url, errorMessage) {
    let response;

    try {
        response = await fetch(url);
    } catch (error) {
        throw new Error("Network error. Check your connection and try again.");
    }

    if (!response.ok) {
        throw new Error(errorMessage);
    }

    return response.json();
}

/* ---------- GEOCODING ---------- */

async function findCities(query, count) {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=${count}&language=en&format=json`;

    const data = await fetchJson(url, "Could not search for this city.");

    return (data.results || []).map(result => ({
        name: result.name,
        region: result.admin1 || "",
        country: result.country || "",
        latitude: result.latitude,
        longitude: result.longitude
    }));
}

async function getCoordinates(city) {
    const [location] = await findCities(city, 1);

    if (!location) {
        throw new Error("City not found. Please try another city.");
    }

    return location;
}

function locationLabel({ name, region, country }) {
    return [name, region === name ? "" : region, country].filter(Boolean).join(", ");
}

/* ---------- WEATHER API ---------- */

async function getWeather(latitude, longitude) {
    const weatherURL =
        `https://api.open-meteo.com/v1/forecast?latitude=${latitude}` +
        `&longitude=${longitude}` +
        `&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,cloud_cover,pressure_msl,wind_speed_10m,wind_direction_10m` +
        `&hourly=temperature_2m,relative_humidity_2m,precipitation_probability,weather_code,wind_speed_10m,visibility,uv_index` +
        `&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,precipitation_sum,wind_speed_10m_max` +
        `&timezone=auto&forecast_days=7`;

    return fetchJson(weatherURL, "Weather data could not be loaded.");
}

/* ---------- AIR QUALITY API ---------- */

async function getAirQuality(latitude, longitude) {
    const url =
        `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${latitude}` +
        `&longitude=${longitude}` +
        `&current=us_aqi,european_aqi,pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone` +
        `&timezone=auto`;

    try {
        const response = await fetch(url);

        if (!response.ok) throw new Error("Air quality unavailable");

        return await response.json();
    } catch (error) {
        return null;
    }
}

/* ---------- SEARCH ---------- */

$("f").addEventListener("submit", async (event) => {
    event.preventDefault();

    const city = $("q").value.trim();

    closeSuggestions();

    if (city) {
        await searchCity(city);
    }
});

async function searchCity(city) {
    const loaded = await loadDashboard(
        () => getCoordinates(city),
        "Searching weather information..."
    );

    if (loaded) saveRecentCity(currentLocation);
}

async function openCity(location) {
    $("q").value = location.name;
    closeSuggestions();

    const loaded = await loadDashboard(
        async () => location,
        "Loading weather information..."
    );

    if (loaded) saveRecentCity(location);
}

async function loadDashboard(resolveLocation, message) {
    const requestId = ++latestRequestId;
    const isStale = () => requestId !== latestRequestId;

    setLoading(true);
    showMessage(message);

    try {
        const location = await resolveLocation();

        if (isStale()) return false;

        const [weather, air] = await Promise.all([
            getWeather(location.latitude, location.longitude),
            getAirQuality(location.latitude, location.longitude)
        ]);

        if (isStale()) return false;

        currentLocation = location;
        currentWeather = weather;

        renderDashboard(weather);
        renderAirQuality(air);

        $("dashboard").classList.remove("hidden");
        $("welcomePanel").classList.add("hidden");

        showMessage("");

        $("dashboard").scrollIntoView({
            behavior: "smooth",
            block: "start"
        });

        return true;
    } catch (error) {
        if (!isStale()) showMessage(error.message, true);

        return false;
    } finally {
        if (!isStale()) setLoading(false);
    }
}

/* ---------- CITY SUGGESTIONS ---------- */

let suggestions = [];
let activeSuggestion = -1;
let suggestionTimer = null;
let suggestionRequestId = 0;

function closeSuggestions() {
    clearTimeout(suggestionTimer);
    suggestionRequestId++;
    suggestions = [];
    renderSuggestions();
}

function renderSuggestions() {
    activeSuggestion = -1;

    $("suggestions").replaceChildren(...suggestions.map((location, index) => {
        const option = document.createElement("li");

        option.id = `suggestion-${index}`;
        option.className = "suggestion";
        option.setAttribute("role", "option");
        option.setAttribute("aria-selected", "false");
        option.textContent = locationLabel(location);

        return option;
    }));

    $("suggestions").classList.toggle("hidden", suggestions.length === 0);
    $("q").setAttribute("aria-expanded", String(suggestions.length > 0));
    $("q").removeAttribute("aria-activedescendant");
}

function highlightSuggestion(index) {
    activeSuggestion = index;

    [...$("suggestions").children].forEach((option, i) => {
        option.setAttribute("aria-selected", String(i === index));
    });

    $("q").setAttribute("aria-activedescendant", `suggestion-${index}`);
}

async function loadSuggestions(query) {
    const requestId = ++suggestionRequestId;

    try {
        const cities = await findCities(query, 6);

        if (requestId !== suggestionRequestId) return;

        const labels = cities.map(locationLabel);

        suggestions = cities.filter((_, i) => labels.indexOf(labels[i]) === i);
    } catch (error) {
        if (requestId !== suggestionRequestId) return;

        suggestions = [];
    }

    renderSuggestions();
}

$("q").addEventListener("input", () => {
    const query = $("q").value.trim();

    closeSuggestions();

    if (query.length >= 2) {
        suggestionTimer = setTimeout(() => loadSuggestions(query), 250);
    }
});

$("q").addEventListener("keydown", event => {
    if (suggestions.length === 0) return;

    if (event.key === "ArrowDown") {
        event.preventDefault();
        highlightSuggestion((activeSuggestion + 1) % suggestions.length);
    } else if (event.key === "ArrowUp") {
        event.preventDefault();
        highlightSuggestion(activeSuggestion <= 0 ? suggestions.length - 1 : activeSuggestion - 1);
    } else if (event.key === "Enter" && activeSuggestion >= 0) {
        event.preventDefault();
        openCity(suggestions[activeSuggestion]);
    } else if (event.key === "Escape") {
        event.preventDefault();
        closeSuggestions();
    }
});

$("q").addEventListener("blur", closeSuggestions);

$("suggestions").addEventListener("mousedown", event => event.preventDefault());

$("suggestions").addEventListener("click", event => {
    const index = [...$("suggestions").children].indexOf(event.target);

    if (index >= 0) openCity(suggestions[index]);
});

/* ---------- LOADING SPINNER ---------- */

function setLoading(loading) {
    const button = $("searchBtn");
    const spinner = $("searchSpinner");
    const buttonText = $("searchBtnText");

    button.setAttribute("aria-busy", loading ? "true" : "false");

    spinner.classList.toggle("hidden", !loading);
    buttonText.textContent = loading ? "Loading..." : "Search";
}

function showMessage(message, isError = false) {
    $("msg").textContent = message;
    $("msg").classList.toggle("error", isError);
}

/* ---------- CURRENT WEATHER ---------- */

function renderDashboard(data) {
    const current = data.current;
    const daily = data.daily;

    const info = weatherInfo(current.weather_code);

    // Update hero background based on current weather
    applyWeatherBackground(current.weather_code);

    $("currentCity").textContent = currentLocation.name;

    $("currentDate").textContent = formatDay(
        current.time.slice(0, 10),
        { weekday: "long", day: "numeric", month: "long" }
    );

    $("currentIcon").textContent = info[1];
    $("currentTemp").textContent = displayTemp(current.temperature_2m);
    $("weatherDescription").textContent = info[0];
    $("feelsLike").textContent = displayTemp(current.apparent_temperature);

    $("tempLow").textContent = displayTemp(daily.temperature_2m_min[0]);
    $("tempHigh").textContent = displayTemp(daily.temperature_2m_max[0]);
    $("humidity").textContent = `${current.relative_humidity_2m}%`;

    $("updatedAt").textContent =
        `Last updated: ${formatTime(current.time)} · Local time`;

    renderSun(data);
    renderHourly(data);
    renderHighlights(data);
    renderForecast(data);
    prepareChart(data);

    $("dashboardTitle").textContent =
        locationLabel(currentLocation);
}

/* ---------- SUNRISE & SUNSET ---------- */

function renderSun(data) {
    const sunrise = data.daily.sunrise[0];
    const sunset = data.daily.sunset[0];

    const sunriseDate = new Date(sunrise);
    const sunsetDate = new Date(sunset);
    const now = new Date(data.current.time);

    const duration = (sunsetDate - sunriseDate) / 3600000;

    if (duration <= 0 || duration >= 24) {
        const isPolarDay = duration >= 24;

        $("sunrise").textContent = "--:--";
        $("sunset").textContent = "--:--";
        $("daylightDuration").textContent = isPolarDay
            ? "Polar day: the sun does not set today"
            : "Polar night: the sun does not rise today";
        $("sunProgress").style.width = isPolarDay ? "100%" : "0%";
        return;
    }

    $("sunrise").textContent = formatTime(sunrise);
    $("sunset").textContent = formatTime(sunset);

    const hours = Math.floor(duration);
    const minutes = Math.round((duration - hours) * 60);

    $("daylightDuration").textContent =
        `Daylight duration: ${hours}h ${minutes}m`;

    let progress = ((now - sunriseDate) / (sunsetDate - sunriseDate)) * 100;

    progress = Math.max(0, Math.min(100, progress));

    $("sunProgress").style.width = `${progress}%`;
}

/* ---------- HOURLY FORECAST ---------- */

function renderHourly(data) {
    const { current, hourly } = data;
    const startIndex = getCurrentHourIndex(data);

    const container = $("hourly");
    container.innerHTML = "";

    for (let i = startIndex; i < Math.min(startIndex + 8, hourly.time.length); i++) {
        const isNow = i === startIndex;
        const info = weatherInfo(isNow ? current.weather_code : hourly.weather_code[i]);
        const temperature = isNow ? current.temperature_2m : hourly.temperature_2m[i];
        const rainChance = hourly.precipitation_probability[i + 1] ?? 0;

        const card = document.createElement("div");
        card.className = "hour-card";

        const timeLabel = isNow
            ? "Now"
            : formatTime(hourly.time[i]);

        card.innerHTML = `
            <div class="hour-time">${timeLabel}</div>
            <div class="hour-icon">${info[1]}</div>
            <strong>${displayTemp(temperature)}</strong>
            <div class="hour-time">💧 ${rainChance}%</div>
        `;

        container.appendChild(card);
    }
}

/* ---------- HIGHLIGHTS ---------- */

function renderHighlights(data) {
    const current = data.current;
    const hourly = data.hourly;
    const daily = data.daily;

    const index = getCurrentHourIndex(data);

    const values = [
        {
            icon: "💧",
            name: "Humidity",
            value: `${current.relative_humidity_2m}%`,
            detail: "Relative humidity"
        },
        {
            icon: "💨",
            name: "Wind Speed",
            value: windSpeed(current.wind_speed_10m),
            detail: "Current wind speed"
        },
        {
            icon: "🌡️",
            name: "Pressure",
            value: `${Math.round(current.pressure_msl)} hPa`,
            detail: "Sea level pressure"
        },
        {
            icon: "☀️",
            name: "UV Index",
            value: daily.uv_index_max[0]?.toFixed(1) ?? "--",
            detail: "Today's maximum UV"
        },
        {
            icon: "☁️",
            name: "Cloud Cover",
            value: `${current.cloud_cover}%`,
            detail: "Cloud coverage"
        },
        {
            icon: "🌧️",
            name: "Rain Chance",
            value: `${hourly.precipitation_probability[index + 1] ?? 0}%`,
            detail: "Next hourly probability"
        },
        {
            icon: "👁️",
            name: "Visibility",
            value: hourly.visibility[index] != null
                ? `${(hourly.visibility[index] / 1000).toFixed(1)} km`
                : "--",
            detail: "Estimated visibility"
        },
        {
            icon: "🌬️",
            name: "Wind Direction",
            value: `${Math.round(current.wind_direction_10m)}°`,
            detail: "Compass direction"
        }
    ];

    $("highlights").innerHTML = values.map(item => `
        <article class="highlight-card">
            <div class="highlight-top">
                <span class="card-label">${item.name.toUpperCase()}</span>
                <span class="highlight-icon">${item.icon}</span>
            </div>
            <h4>${item.name}</h4>
            <strong>${item.value}</strong>
            <small>${item.detail}</small>
        </article>
    `).join("");
}

/* ---------- AIR QUALITY ---------- */

function getAQIStatus(aqi) {
    if (aqi <= 50) return ["Good", "#20b982"];
    if (aqi <= 100) return ["Moderate", "#d6a62b"];
    if (aqi <= 150) return ["Unhealthy for Sensitive Groups", "#e78b35"];
    if (aqi <= 200) return ["Unhealthy", "#e65d62"];
    if (aqi <= 300) return ["Very Unhealthy", "#a66bd5"];
    return ["Hazardous", "#9e3b46"];
}

function renderAirQuality(data) {
    if (!data || !data.current || data.current.us_aqi == null) {
        $("airContent").innerHTML =
            `<p class="muted">Air quality data is currently unavailable for this location.</p>`;
        return;
    }

    const current = data.current;
    const aqi = current.us_aqi;
    const status = getAQIStatus(aqi);

    const pollutants = [
        ["PM2.5", current.pm2_5, "µg/m³"],
        ["PM10", current.pm10, "µg/m³"],
        ["Ozone", current.ozone, "µg/m³"],
        ["NO₂", current.nitrogen_dioxide, "µg/m³"],
        ["SO₂", current.sulphur_dioxide, "µg/m³"],
        ["CO", current.carbon_monoxide, "µg/m³"]
    ];

    $("airContent").innerHTML = `
        <div class="air-overview">
            <div>
                <span class="card-label">US AIR QUALITY INDEX</span>
                <div class="aqi-number">${Math.round(aqi)}</div>
                <span class="muted">Lower is generally better</span>
            </div>
            <span class="aqi-status" style="background:${status[1]}20;color:${status[1]}">
                ${status[0]}
            </span>
        </div>

        <div class="pollutants">
            ${pollutants.map(item => `
                <div class="pollutant">
                    <span>${item[0]}</span>
                    <strong>${item[1] == null ? "--" : Number(item[1]).toFixed(1)}</strong>
                    <span>${item[2]}</span>
                </div>
            `).join("")}
        </div>
    `;
}

/* ---------- 7 DAY FORECAST ---------- */

function renderForecast(data) {
    const daily = data.daily;

    $("days").innerHTML = daily.time.map((date, i) => {
        const info = weatherInfo(daily.weather_code[i]);

        const day = i === 0
            ? "Today"
            : formatDay(date);

        return `
            <article class="forecast-card">
                <div class="forecast-day">${day}</div>
                <div class="forecast-icon">${info[1]}</div>
                <div class="forecast-description">${info[0]}</div>
                <div class="forecast-temperatures">
                    <strong>${displayTemp(daily.temperature_2m_max[i])}</strong>
                    <span>${displayTemp(daily.temperature_2m_min[i])}</span>
                </div>
            </article>
        `;
    }).join("");
}

/* ---------- TEMPERATURE GRAPH ---------- */

function prepareChart(data) {
    const hourly = data.hourly;
    const startIndex = getCurrentHourIndex(data);

    chartData = {
        times: hourly.time.slice(startIndex, startIndex + 24),
        temperatures: hourly.temperature_2m.slice(startIndex, startIndex + 24)
    };

    const values = chartData.temperatures;

    $("chartRange").textContent =
        `${displayTemp(Math.min(...values))} / ${displayTemp(Math.max(...values))}`;

    $("chartLabels").innerHTML = chartData.times
        .map((time, i) => {
            if (i % 4 !== 0) return "";

            const position = i / Math.max(chartData.times.length - 1, 1);
            const label = new Date(time).toLocaleTimeString([], { hour: "numeric" });

            return `<span style="--position:${position}">${label}</span>`;
        })
        .join("");

    requestAnimationFrame(drawChart);
}

function drawChart() {
    if (!chartData) return;

    const canvas = $("tempChart");
    const ctx = canvas.getContext("2d");

    const width = canvas.clientWidth;
    const height = 190;
    const ratio = window.devicePixelRatio || 1;

    canvas.width = width * ratio;
    canvas.height = height * ratio;

    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

    const values = chartData.temperatures.map(value =>
        currentUnit === "fahrenheit"
            ? (value * 9 / 5) + 32
            : value
    );

    const min = Math.min(...values) - 3;
    const max = Math.max(...values) + 3;

    const left = 24;
    const right = width - 20;
    const top = 20;
    const bottom = height - 25;

    const points = values.map((value, index) => {
        const x = left + (index / Math.max(values.length - 1, 1)) * (right - left);
        const y = bottom - ((value - min) / (max - min || 1)) * (bottom - top);

        return { x, y, value };
    });

    const isDark = document.body.classList.contains("dark");

    ctx.clearRect(0, 0, width, height);

    /* GRID LINES */

    ctx.strokeStyle = isDark ? "#242424" : "#e9eef6";
    ctx.lineWidth = 1;

    for (let i = 0; i < 4; i++) {
        const y = top + i * ((bottom - top) / 3);

        ctx.beginPath();
        ctx.moveTo(left, y);
        ctx.lineTo(right, y);
        ctx.stroke();
    }

    /* AREA */

    const gradient = ctx.createLinearGradient(0, top, 0, bottom);
    gradient.addColorStop(0, "rgba(67,136,245,.28)");
    gradient.addColorStop(1, "rgba(67,136,245,0)");

    ctx.beginPath();
    ctx.moveTo(points[0].x, bottom);

    points.forEach(point => ctx.lineTo(point.x, point.y));

    ctx.lineTo(points[points.length - 1].x, bottom);
    ctx.closePath();

    ctx.fillStyle = gradient;
    ctx.fill();

    /* LINE */

    ctx.beginPath();

    points.forEach((point, index) => {
        if (index === 0) ctx.moveTo(point.x, point.y);
        else ctx.lineTo(point.x, point.y);
    });

    ctx.strokeStyle = "#4388f5";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke();

    /* POINTS */

    points.forEach((point, index) => {
        if (index % 4 !== 0 && index !== 0) return;

        ctx.beginPath();
        ctx.arc(point.x, point.y, 4, 0, Math.PI * 2);
        ctx.fillStyle = "#4388f5";
        ctx.fill();

        ctx.fillStyle = isDark ? "#ffffff" : "#17243b";
        ctx.font = "11px DM Sans";
        ctx.textAlign = "center";
        ctx.fillText(`${Math.round(point.value)}°`, point.x, point.y - 12);
    });
}

window.addEventListener("resize", () => {
    if (chartData) drawChart();
});

/* ---------- RECENT CITIES ---------- */

function getRecentCities() {
    try {
        const cities = JSON.parse(localStorage.getItem("skycast-recent"));

        return Array.isArray(cities)
            ? cities.map(city => typeof city === "string" ? { name: city } : city)
            : [];
    } catch (error) {
        return [];
    }
}

function saveRecentCity(location) {
    const label = locationLabel(location);
    const cities = getRecentCities().filter(city =>
        locationLabel(city) !== label &&
        (city.latitude !== undefined || city.name !== location.name)
    );

    localStorage.setItem(
        "skycast-recent",
        JSON.stringify([location, ...cities].slice(0, 5))
    );

    renderRecentCities();
}

function renderRecentCities() {
    const cities = getRecentCities();

    $("recentRow").classList.toggle("hidden", cities.length === 0);

    $("recentCities").replaceChildren(...cities.map(city => {
        const button = document.createElement("button");

        button.className = "city-chip";
        button.textContent = city.name;
        button.title = locationLabel(city);
        button.addEventListener("click", () => {
            if (city.latitude === undefined) searchCity(city.name);
            else openCity(city);
        });

        return button;
    }));
}

renderRecentCities();

/* ---------- POPULAR CITIES ---------- */

document.querySelectorAll(".city-chip[data-city]").forEach(button => {
    button.addEventListener("click", () => {
        const city = button.dataset.city;
        $("q").value = city;
        searchCity(city);
    });
});

/* ---------- CURRENT LOCATION ---------- */

const locationErrors = {
    1: "Location permission denied. Please allow location access.",
    2: "Your location is currently unavailable. Please try again.",
    3: "Finding your location took too long. Please try again."
};

function getCurrentPosition() {
    return new Promise((resolve, reject) => {
        if (!navigator.geolocation) {
            reject(new Error("Your browser does not support location services."));
            return;
        }

        navigator.geolocation.getCurrentPosition(
            resolve,
            error => reject(new Error(locationErrors[error.code] || locationErrors[2])),
            { timeout: 10000, maximumAge: 300000 }
        );
    });
}

$("locationBtn").addEventListener("click", () => {
    loadDashboard(async () => {
        const { coords } = await getCurrentPosition();

        return {
            name: "My Location",
            country: "",
            latitude: coords.latitude,
            longitude: coords.longitude
        };
    }, "Getting your location...");
});

/* ---------- INITIAL ---------- */

showMessage("Search a city to see live weather information.");