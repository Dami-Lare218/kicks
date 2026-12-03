# Authentication and Authorization

## Authentication Technology

- Kicks uses JWT-based authentication.
- Follow industry best practices for authentication and token handling.
- The server issues a signed JWT on successful login and signup.
- The client stores the token and sends it with every authenticated API request.
- Server authentication middleware verifies the token and attaches the authenticated user to the request.

## Password Security

- Use bcrypt to hash passwords.
- Never store passwords in plain text.
- Password verification must use the appropriate bcrypt comparison method.

## User Roles

Kicks has two roles:

- `customer`
- `admin`

## Route Protection

### Customer Routes

- Customer routes require a valid authentication token.
- The server must verify the token before granting access.

### Admin Routes

- Admin routes require a valid authentication token and the `admin` role.
- The server must check the user's role through authentication/authorization middleware.
- Never trust a role or permission supplied by the client as proof of admin access.

## Client-Side Role Handling

- The client also checks the authenticated user's role.
- Use the role to hide or display admin UI appropriately.
- Client-side role checks are only for UI visibility and user experience.
- They must never replace server-side authorization.
