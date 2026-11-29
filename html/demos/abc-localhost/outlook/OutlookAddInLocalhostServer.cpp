// Local HTTPS server for the Outlook send add-in. It uses header-only
// cpp-httplib with OpenSSL and listens on 127.0.0.1:81. POST /check
// takes the form field marker=present or marker=absent. HTTP 200 returns
// the allow decision and a plain-text note for the draft.
// Library: https://github.com/yhirose/cpp-httplib

// Enable HTTPS in cpp-httplib through OpenSSL.
#define CPPHTTPLIB_OPENSSL_SUPPORT
#include <httplib.h>

#include <chrono>
#include <cstdlib>
#include <ctime>
#include <grp.h>
#include <iostream>
#include <pwd.h>
#include <sstream>
#include <string_view>
#include <unistd.h>

namespace {

// Keep each value on one line, including binary data and terminal controls.
void writeLogValue(std::ostream& log, std::string_view value) {
    constexpr char hex[] = "0123456789ABCDEF";
    log << '"';
    for (const unsigned char byte : value) {
        if (byte == '"' || byte == '\\') {
            log << '\\' << static_cast<char>(byte);
        } else if (byte < 0x20 || byte >= 0x7F) {
            log << "\\x" << hex[byte >> 4] << hex[byte & 0x0F];
        } else {
            log << static_cast<char>(byte);
        }
    }
    log << '"';
}

void writeLogHeaders(std::ostream& log, const httplib::Headers& headers) {
    // Use the same case-insensitive header lookup as the HTTP server.
    static const httplib::Headers credentials = {
        {"Authorization", ""}, {"Proxy-Authorization", ""},
        {"Cookie", ""}, {"Set-Cookie", ""},
    };
    for (const auto& [name, value] : headers) {
        log << "  " << name << ": ";
        writeLogValue(log, credentials.count(name) ? "REDACTED" : value);
        log << '\n';
    }
}

void logExchange(const httplib::Request& request, const httplib::Response& response) {
    // cpp-httplib calls this logger with the final status and headers before it writes the response.
    const auto elapsed = std::chrono::duration<double, std::milli>(
        std::chrono::steady_clock::now() - request.start_time_);
    const std::string_view responseBody = request.method == "HEAD" ? std::string_view{} : response.body;

    std::ostringstream log;
    log << "[HTTP] Request from " << request.remote_addr << ':' << request.remote_port << ' ';
    writeLogValue(log, request.method);
    log << ' ';
    writeLogValue(log, request.target);
    log << ' ';
    writeLogValue(log, request.version);
    log << '\n';
    writeLogHeaders(log, request.headers);
    log << "  Request body (" << request.body.size() << " bytes): ";
    writeLogValue(log, request.body);
    log << "\n[HTTP] Response " << response.version << ' ' << response.status << ' '
        << httplib::status_message(response.status) << " (" << elapsed.count() << " ms)\n";
    writeLogHeaders(log, response.headers);
    log << "  Response body (" << responseBody.size() << " bytes): ";
    writeLogValue(log, responseBody);
    log << '\n';
    std::cout << log.str();
}

std::string decisionJson(bool allow, std::string_view utcTime, std::string_view userAgent) {
    std::string json = allow ? R"({"allow":true,"note":")" : R"({"allow":false,"note":")";
    json += R"(Processed by Outlook Send Check\n)";
    json += R"(https://i0532386223.me/demos/abc-localhost/outlook/events\n)";
    json += "First processed at (UTC): ";
    json += utcTime;
    json += R"(\nBrowser user agent: )";

    // Keep the User-Agent on one line and escape characters that have meaning in JSON.
    for (const unsigned char byte : userAgent.substr(0, 512)) {
        if (byte == '"' || byte == '\\') json += '\\';
        json += byte >= 0x20 && byte <= 0x7e ? static_cast<char>(byte) : '?';
    }
    json += "\"}\n";
    return json;
}

} // namespace

int main(int argc, char* argv[]) {
    std::cout << std::unitbuf;
    if (argc != 3) {
        std::cout << "Usage: OutlookServer CERT_PEM KEY_PEM\n";
        return EXIT_FAILURE;
    }

    // Load the certificate and private key for outlook-test.localhost.
    // TLS uses these files to authenticate the server.
    std::cout << "Load the TLS certificate and key.\n";
    httplib::SSLServer server(argv[1], argv[2]);
    if (!server.is_valid()) {
        std::cout << "Could not load the certificate or key. Check the PEM files.\n";
        return EXIT_FAILURE;
    }

    // The add-in sends one short form field. Limit the request size.
    server.set_payload_max_length(128);
    // Log at the server level so errors from outside the POST handler also appear.
    server.set_logger(logExchange);
    server.set_error_logger([](const httplib::Error& error, const httplib::Request* request) {
        std::ostringstream log;
        log << "[HTTP] Server error: " << error;
        if (request) {
            log << " from " << request->remote_addr << ':' << request->remote_port;
        }
        log << '\n';
        std::cout << log.str();
    });
    server.Post("/check", [](const httplib::Request& request, httplib::Response& response) {
        std::cout << "Handle POST /check. Check the Outlook runtime origin.\n";
        // The browser sets Origin from the hosted event page. Accept that origin
        // and local command-line checks without an Origin header.
        constexpr auto site = "https://i0532386223.me";
        const auto origin = request.get_header_value("Origin");
        if (!origin.empty() && origin != site) {
            response.status = 403;
            std::cout << "Reject POST /check from another origin (HTTP 403).\n";
            return;
        }
        // This CORS header lets the Outlook event script read the decision.
        response.set_header("Access-Control-Allow-Origin", site);
        // Each Send action needs its own decision. Tell HTTP caches not to store it.
        response.set_header("Cache-Control", "no-store");

        // cpp-httplib reads URL-encoded form fields into params. Read one body field.
        const auto marker = request.get_param_value("marker");
        if (request.target.find('?') != std::string::npos || request.params.size() != 1 ||
            (marker != "present" && marker != "absent")) {
            response.status = 400;
            response.set_content("Expected marker=present or marker=absent in the form body.\n",
                                 "text/plain; charset=utf-8");
            std::cout << "Reject an invalid Outlook form body (HTTP 400).\n";
            return;
        }

        // Create the note after validation. Use the server clock in UTC and the request User-Agent.
        const auto now = std::time(nullptr);
        std::tm utc{};
        char utcTime[32]{};
        if (now == static_cast<std::time_t>(-1) || !gmtime_r(&now, &utc) ||
            std::strftime(utcTime, sizeof(utcTime), "%Y-%m-%dT%H:%M:%SZ", &utc) == 0) {
            std::cout << "Could not format the UTC time for the processing note (HTTP 500).\n";
            response.status = 500;
            response.set_content(R"({"error":"Could not format the processing note time."})", "application/json");
            return;
        }
        const auto userAgent = request.get_header_value("User-Agent");
        const bool allow = marker == "absent";
        response.set_content(decisionJson(allow, utcTime, userAgent.empty() ? "Unavailable" : userAgent),
                             "application/json");
        std::cout << "Return HTTP 200. " << (allow ? "Allow send.\n" : "Block send.\n");
    });

    // Bind to IPv4 loopback so the server accepts connections only on this Mac.
    // macOS needs root to open this loopback port.
    std::cout << "Bind the HTTPS server to 127.0.0.1:81.\n";
    if (!server.bind_to_port("127.0.0.1", 81)) {
        std::cout << "Could not bind port 81. Use sudo and check that the port is free.\n";
        return EXIT_FAILURE;
    }

    // Give up root before accepting TLS connections.
    if (geteuid() == 0) {
        std::cout << "Switch to the nobody account.\n";
        const auto* account = getpwnam("nobody");
        if (!account || account->pw_uid == 0 ||
            setgroups(1, &account->pw_gid) != 0 || setgid(account->pw_gid) != 0 ||
            setuid(account->pw_uid) != 0) {
            std::cout << "Could not drop root privileges. Stop the server.\n";
            return EXIT_FAILURE;
        }
    }

    std::cout << "Ready for POST https://outlook-test.localhost:81/check\n";
    if (!server.listen_after_bind()) {
        std::cout << "The HTTPS listener failed.\n";
        return EXIT_FAILURE;
    }
    return EXIT_SUCCESS;
}
