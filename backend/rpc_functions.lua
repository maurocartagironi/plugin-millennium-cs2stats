local logger     = require("logger")
local millennium = require("millennium")
local http       = require("http")
local utils      = require("utils")

-- Las respuestas de las APIs ya son JSON: el backend solo hace de proxy
-- (evita CORS en la página de perfil) y cachea. El parseo se hace en el webview.

local LEETIFY_URL = "https://api-public.cs-prod.leetify.com/v3/profile?steam64_id="
local FACEIT_URL  = "https://open.faceit.com/data/v4"
local CACHE_SEC   = 10 * 60
local USER_AGENT  = "CS2ProfileStats/1.0 (Millennium plugin)"

local cache = {}

local function now()
    return math.floor(utils.time())
end

local function json_str(v)
    if v == nil then return "null" end
    v = tostring(v):gsub('\\', '\\\\'):gsub('"', '\\"'):gsub("[%c]", " ")
    return '"' .. v .. '"'
end

local function get_key(name)
    local v = millennium.config.get(name)
    if type(v) ~= "string" then return "" end
    return (v:gsub("^%s+", ""):gsub("%s+$", ""))
end

local function is_steamid(id)
    return type(id) == "string" and id:match("^%d+$") ~= nil and #id == 17
end

local function cached(key, fn)
    local c = cache[key]
    if c and (now() - c.at) < CACHE_SEC then return c.value end
    local value = fn()
    cache[key] = { value = value, at = now() }
    return value
end

-- { "status": <http>, "body": <json crudo o null>, "error": <texto o null> }
local function wrap(res, err)
    if not res then
        return string.format('{"status":0,"body":null,"error":%s}', json_str(err or "sin respuesta"))
    end
    local body = res.body
    local looks_json = body and body:match("^%s*[{%[]") ~= nil
    return string.format('{"status":%d,"body":%s,"error":null}', res.status, looks_json and body or "null")
end

---@ffi
--- Perfil de Leetify (Premier, nivel FACEIT, partidas, winrate)
---@param steamid string
---@return string
function getLeetify(steamid)
    if not is_steamid(steamid) then return '{"status":0,"body":null,"error":"steamid inválido"}' end
    return cached("leetify:" .. steamid, function()
        local headers = { ["Accept"] = "application/json" }
        local key = get_key("leetifyKey")
        if key ~= "" then headers["_leetify_key"] = key end
        local res, err = http.get(LEETIFY_URL .. steamid, { timeout = 15, headers = headers, user_agent = USER_AGENT })
        if not res or res.status ~= 200 then
            logger:warn("Leetify " .. steamid .. ": " .. tostring(err or (res and res.status)))
        end
        return wrap(res, err)
    end)
end

---@ffi
--- Jugador y estadísticas de FACEIT (requiere API key de developers.faceit.com)
---@param steamid string
---@return string
function getFaceit(steamid)
    if not is_steamid(steamid) then return '{"player":null,"stats":null,"error":"steamid inválido"}' end
    local key = get_key("faceitKey")
    if key == "" then return '{"player":null,"stats":null,"error":"sin_key"}' end

    return cached("faceit:" .. steamid, function()
        local opts = {
            timeout = 15,
            user_agent = USER_AGENT,
            headers = { ["Authorization"] = "Bearer " .. key, ["Accept"] = "application/json" },
        }

        local res, err = http.get(FACEIT_URL .. "/players?game=cs2&game_player_id=" .. steamid, opts)
        if not res or res.status ~= 200 then
            local status = res and res.status or 0
            logger:warn("FACEIT jugador " .. steamid .. ": " .. tostring(err or status))
            return string.format('{"player":null,"stats":null,"status":%d,"error":%s}', status,
                json_str(status == 404 and "no_encontrado" or (status == 401 and "key_invalida" or (err or ("HTTP " .. status)))))
        end

        local player_id = string.match(res.body, '"player_id"%s*:%s*"([^"]+)"')
        local stats_body = "null"
        if player_id then
            local sres = http.get(FACEIT_URL .. "/players/" .. player_id .. "/stats/cs2", opts)
            if sres and sres.status == 200 and sres.body:match("^%s*{") then
                stats_body = sres.body
            end
        end

        return string.format('{"player":%s,"stats":%s,"error":null}', res.body, stats_body)
    end)
end

---@ffi
--- Guarda una API key (faceitKey o leetifyKey)
---@param name string
---@param value string
---@return boolean
function setKey(name, value)
    if name ~= "faceitKey" and name ~= "leetifyKey" then return false end
    millennium.config.set(name, value or "")
    cache = {}
    return true
end

-- Opciones de visualización ("1" = mostrar, "0" = ocultar)
local TOGGLES = { showPremier = true, showFaceit = true }

local function get_toggle(name)
    local v = millennium.config.get(name)
    if v == nil then return TOGGLES[name] end
    return v == true or v == "1" or v == 1
end

---@ffi
--- Activa u oculta una sección (showPremier, showFaceit)
---@param name string
---@param value boolean
---@return boolean
function setToggle(name, value)
    if TOGGLES[name] == nil then return false end
    millennium.config.set(name, (value == true or value == "true" or value == "1") and "1" or "0")
    return true
end

---@ffi
---@return string
function getToggles()
    return string.format('{"showPremier":%s,"showFaceit":%s}',
        tostring(get_toggle("showPremier")), tostring(get_toggle("showFaceit")))
end

---@ffi
---@return string
function getKeys()
    return string.format('{"faceitKey":%s,"leetifyKey":%s}', json_str(get_key("faceitKey")), json_str(get_key("leetifyKey")))
end

logger:info("CS2 Profile Stats: funciones RPC registradas")
