// Ersetzt Open-Meteo in den End-to-End-Tests, damit kein Test ins Netz geht.
import http from "node:http";

http
  .createServer((request, response) => {
    const url = new URL(request.url, "http://localhost");
    const body =
      url.pathname === "/search"
        ? { results: [{ name: "Testort", latitude: 52.4, longitude: 13.1, country: "Testland" }] }
        : {
            daily: {
              weather_code: [63],
              temperature_2m_max: [12],
              temperature_2m_min: [3],
              precipitation_sum: [4.5],
              wind_speed_10m_max: [20],
            },
          };
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify(body));
  })
  .listen(Number(process.argv[2]), "127.0.0.1");
