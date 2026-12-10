local logger     = require("logger")
local millennium = require("millennium")

require("rpc_functions")

local function on_load()
    logger:info("CS2 Profile Stats cargado (Millennium " .. millennium.version() .. ")")
    millennium.ready()
end

local function on_unload()
    logger:info("CS2 Profile Stats descargado")
end

return {
    on_load = on_load,
    on_unload = on_unload,
}
