local logger     = require("logger")
local millennium = require("millennium")
local http       = require("http")
local utils      = require("utils")
local fs         = require("fs")

-- Las respuestas de las APIs ya son JSON: el backend solo hace de proxy
-- (evita CORS en la página de perfil) y cachea. El parseo se hace en el webview.

local LEETIFY_BASE = "https://api-public.cs-prod.leetify.com"
local LEETIFY_URL  = LEETIFY_BASE .. "/v3/profile?steam64_id="
local FACEIT_URL  = "https://open.faceit.com/data/v4"
local CACHE_SEC   = 30 * 60   -- Leetify permite hasta 8 horas; 30 minutos reparte mejor el límite de la key compartida
local USER_AGENT  = "CS2ProfileStats/1.0 (Millennium plugin)"

-- Keys incluidas en el plugin, compartidas por todos los usuarios.
-- Cada usuario puede cargar la suya en los ajustes y esa tiene prioridad.
-- FACEIT solo ofrece keys "Server side" (una por cuenta); si se revoca, se crea otra y se actualiza acá.
local BUILTIN_KEYS = {
    leetifyKey = "4f0ee0b1-5225-4ab3-8a18-0b6ad63874f1",
    faceitKey  = "0ad61b16-2af2-4b4a-80fd-e44dcb4a15a4",
}

local cache = {}

local function now()
    return math.floor(utils.time())
end

local function json_str(v)
    if v == nil then return "null" end
    v = tostring(v):gsub('\\', '\\\\'):gsub('"', '\\"'):gsub("[%c]", " ")
    return '"' .. v .. '"'
end

local function trim(v)
    if type(v) ~= "string" then return "" end
    return (v:gsub("^%s+", ""):gsub("%s+$", ""))
end

-- Key propia del usuario si la cargó; si no, la incluida en el plugin
local function get_key(name)
    local own = trim(millennium.config.get(name))
    if own ~= "" then return own end
    return BUILTIN_KEYS[name] or ""
end

-- Solo la key que cargó el usuario (para mostrarla en los ajustes)
local function get_own_key(name)
    return trim(millennium.config.get(name))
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

-- Perfil de Leetify (Premier, nivel FACEIT, partidas, winrate)
local function leetify_impl(steamid)
    if not is_steamid(steamid) then return '{"status":0,"body":null,"error":"steamid inválido"}' end
    -- La API pública de Leetify exige una API key en todas las consultas
    local key = get_key("leetifyKey")
    if key == "" then return '{"status":401,"body":null,"error":"sin_key"}' end
    return cached("leetify:" .. steamid, function()
        local headers = { ["Accept"] = "application/json", ["_leetify_key"] = key }
        local res, err = http.get(LEETIFY_URL .. steamid, { timeout = 15, headers = headers, user_agent = USER_AGENT })
        if not res or res.status ~= 200 then
            logger:warn("Leetify " .. steamid .. ": " .. tostring(err or (res and res.status)))
        elseif millennium.config.get("debugLeetify") == "1" then
            -- Diagnóstico: con debugLeetify = "1" en la configuración, muestra la respuesta
            logger:info("Leetify " .. steamid .. " respuesta: " .. string.sub(res.body or "", 1, 4000))
        end
        return wrap(res, err)
    end)
end

-- Jugador y estadísticas de FACEIT (requiere API key de developers.faceit.com)
local function faceit_impl(steamid)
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

        logger:info("FACEIT " .. steamid .. ": jugador encontrado")
        local player_id = string.match(res.body, '"player_id"%s*:%s*"([^"]+)"')
        local stats_body = "null"
        if player_id then
            local sres = http.get(FACEIT_URL .. "/players/" .. player_id .. "/stats/cs2", opts)
            if sres and sres.status == 200 and sres.body:match("^%s*{") then
                stats_body = sres.body
            else
                logger:warn("FACEIT estadísticas " .. steamid .. ": " .. tostring(sres and sres.status or "sin respuesta"))
            end
        end

        return string.format('{"player":%s,"stats":%s,"error":null}', res.body, stats_body)
    end)
end

---@ffi
--- Jugador y estadísticas de FACEIT
---@param steamid string
---@return string
function getFaceit(steamid)
    local ok, result = pcall(faceit_impl, steamid)
    if ok then return result end
    logger:error("FACEIT error interno: " .. tostring(result))
    return string.format('{"player":null,"stats":null,"error":%s}', json_str("error interno"))
end

---@ffi
--- Perfil de Leetify (Premier, nivel FACEIT, partidas, winrate)
---@param steamid string
---@return string
function getLeetify(steamid)
    local ok, result = pcall(leetify_impl, steamid)
    if ok then return result end
    logger:error("Leetify error interno: " .. tostring(result))
    return string.format('{"status":0,"body":null,"error":%s}', json_str("error interno"))
end

-- Imágenes de rango de Premier tomadas de la instalación de CS2 del usuario.
-- El plugin no incluye imágenes de Valve: el usuario las exporta de sus archivos
-- del juego a una carpeta y las nombra premier-1 ... premier-7 (de gris a dorado).
local RANK_EXTS = { png = "image/png", webp = "image/webp", svg = "image/svg+xml", jpg = "image/jpeg" }
local rank_images_cache = nil

local function default_ranks_folder()
    local ok, steam = pcall(millennium.steam_path)
    if not ok or type(steam) ~= "string" or steam == "" then return "" end
    return steam .. "/millennium/cs2-ranks"
end

local function ranks_folder()
    local own = trim(millennium.config.get("ranksFolder"))
    if own ~= "" then return own end
    return default_ranks_folder()
end

local function load_rank_images()
    local folder = ranks_folder()
    local parts, found = {}, 0
    if folder ~= "" and fs.is_directory(folder) then
        for tier = 1, 7 do
            for ext, mime in pairs(RANK_EXTS) do
                local path = folder .. "/premier-" .. tier .. "." .. ext
                if fs.is_file(path) then
                    local data = utils.read_file(path)
                    if data and #data > 0 and #data < 512 * 1024 then
                        table.insert(parts, string.format('"%d":"data:%s;base64,%s"', tier, mime, utils.base64_encode(data)))
                        found = found + 1
                    end
                    break
                end
            end
        end
    end
    logger:info("Imágenes de rango: " .. found .. " encontradas en " .. (folder ~= "" and folder or "(sin carpeta)"))
    return string.format('{"folder":%s,"premier":{%s}}', json_str(folder), table.concat(parts, ","))
end

---@ffi
--- Imágenes de rango de Premier (data URIs) leídas de la carpeta configurada
---@return string
function getRankImages()
    if rank_images_cache then return rank_images_cache end
    local ok, result = pcall(load_rank_images)
    if not ok then
        logger:error("Imágenes de rango: " .. tostring(result))
        return '{"folder":"","premier":{}}'
    end
    rank_images_cache = result
    return result
end

---@ffi
--- Cambia la carpeta de imágenes de rango ("" = carpeta por defecto) y las vuelve a leer
---@param path string
---@return string
function setRanksFolder(path)
    millennium.config.set("ranksFolder", trim(path))
    rank_images_cache = nil
    return getRankImages()
end

---@ffi
--- Carpeta por defecto donde se buscan las imágenes
---@return string
function getRanksFolderInfo()
    return string.format('{"current":%s,"default":%s,"own":%s}', json_str(ranks_folder()), json_str(default_ranks_folder()), json_str(trim(millennium.config.get("ranksFolder"))))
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

---@ffi
--- Prueba las API keys guardadas. Devuelve el código HTTP de cada servicio
--- (0 = sin key o sin conexión, 200 = válida, 401/403 = inválida).
---@return string
function testKeys()
    local function status_of(url, headers)
        local res = http.get(url, { timeout = 10, headers = headers, user_agent = USER_AGENT })
        return res and res.status or 0
    end

    local lkey, fkey = get_key("leetifyKey"), get_key("faceitKey")
    local leetify = lkey ~= "" and status_of(LEETIFY_BASE .. "/api-key/validate", { ["_leetify_key"] = lkey }) or -1
    local faceit = fkey ~= "" and status_of(FACEIT_URL .. "/games/cs2", { ["Authorization"] = "Bearer " .. fkey }) or -1

    return string.format('{"leetify":%d,"faceit":%d}', leetify, faceit)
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
    return string.format('{"faceitKey":%s,"leetifyKey":%s,"builtinFaceit":%s,"builtinLeetify":%s}',
        json_str(get_own_key("faceitKey")), json_str(get_own_key("leetifyKey")),
        tostring(BUILTIN_KEYS.faceitKey ~= ""), tostring(BUILTIN_KEYS.leetifyKey ~= ""))
end

logger:info("CS2 Profile Stats: funciones RPC registradas")
