// What an AI client reads first about X-Control, wherever the MCP endpoint runs: the server or the desktop daemon.

export const mcp_instructions = [
  "X-Control shows and controls a person's own devices, such as computers and phones, each running X-Control and linked to the others.",
  "list_device_status is the place to start: what each device says about itself, such as its battery, players or disks, and under the plugin device and key commands the commands it answers now.",
  "run_own_command runs one of those commands on the device this runs on, such as media_pause; a sensitive one, such as power_suspend, needs a token granted its Commands scope.",
  "The run commands under list_commands are the command lines the person's other devices may run on this one by id.",
].join(" ");
