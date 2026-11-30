// Local HTTPS server for the browser demo. It uses header-only cpp-httplib
// with OpenSSL. It listens on 127.0.0.1:80. GET / checks the local server.
// GET /reply returns a plain-text greeting to the hosted demo.
// Library: https://github.com/yhirose/cpp-httplib

// Enable HTTPS in cpp-httplib through OpenSSL.
#define CPPHTTPLIB_OPENSSL_SUPPORT
#include <httplib.h>

#include <chrono>
#include <cstdlib>
#include <grp.h>
#include <iostream>
#include <pwd.h>
#include <sstream>
#include <string_view>
#include <unistd.h>

namespace {

// Escape binary data and terminal controls so each value stays on one line.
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
    // Use the HTTP library's case-insensitive lookup to mask credentials.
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
    // cpp-httplib supplies the final status and headers before it writes the response.
    const auto elapsed = std::chrono::duration<double, std::milli>(
        std::chrono::steady_clock::now() - request.start_time_);
    const std::string_view requestBody = request.body;
    const auto bodyPreview = requestBody.substr(0, 512);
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
    log << "  Request body (" << requestBody.size() << " bytes): ";
    writeLogValue(log, bodyPreview);
    if (bodyPreview.size() < requestBody.size()) {
        log << " [truncated]";
    }
    log << "\n[HTTP] Response " << response.version << ' ' << response.status << ' '
        << httplib::status_message(response.status) << " (" << elapsed.count() << " ms)\n";
    writeLogHeaders(log, response.headers);
    log << "  Response body (" << responseBody.size() << " bytes): ";
    writeLogValue(log, responseBody);
    log << '\n';
    std::cout << log.str();
}

} // namespace

int main(int argc, char* argv[]) {
    std::cout << std::unitbuf;
    if (argc != 3) {
        std::cout << "Usage: BrowserServer CERT_PEM KEY_PEM\n";
        return EXIT_FAILURE;
    }

    // Load the certificate and private key for browser-test.localhost.
    // TLS uses these files to authenticate the server.
    std::cout << "Load the TLS certificate and key.\n";
    httplib::SSLServer server(argv[1], argv[2]);
    if (!server.is_valid()) {
        std::cout << "Could not load the certificate or key. Check the PEM files.\n";
        return EXIT_FAILURE;
    }

    // Log at server level to include responses outside the demo routes.
    std::cout << "Enable HTTP request, response, and server error logging.\n";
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

    // A direct browser visit checks the listener and TLS before the hosted request.
    server.Get("/", [](const httplib::Request&, httplib::Response& response) {
        response.set_header("Cache-Control", "no-store");
        response.set_content("hello", "text/plain; charset=utf-8");
    });

    server.Get("/reply", [](const httplib::Request& request, httplib::Response& response) {
        // Origin identifies the site that sent the browser request.
        // Accept the hosted site and direct local checks with no Origin header.
        constexpr auto site = "https://i0532386223.me";
        const auto origin = request.get_header_value("Origin");
        if (!origin.empty() && origin != site) {
            response.status = 403;
            std::cout << "Reject GET /reply from another origin.\n";
            return;
        }
        // The hosted page and this server have different origins.
        // This CORS header lets the hosted page's JavaScript read the reply.
        response.set_header("Access-Control-Allow-Origin", site);
        // Keep the reply out of HTTP caches so each click can show a live response.
        response.set_header("Cache-Control", "no-store");
        // Send the reply as plain UTF-8 text.
        response.set_content("Hello from the Browser HTTPS server.\n", "text/plain; charset=utf-8");
    });

    // Bind to IPv4 loopback so the server accepts connections only on this Mac.
    // macOS needs root to open this loopback port.
    std::cout << "Bind the HTTPS server to 127.0.0.1:80.\n";
    if (!server.bind_to_port("127.0.0.1", 80)) {
        std::cout << "Could not bind port 80. Use sudo and check that the port is free.\n";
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

    std::cout << "Ready at https://browser-test.localhost:80/ (GET / and GET /reply).\n";
    if (!server.listen_after_bind()) {
        std::cout << "The HTTPS listener failed.\n";
        return EXIT_FAILURE;
    }
    return EXIT_SUCCESS;
}
