package resolver

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"golang.org/x/crypto/bcrypt"

	"tallysup-backend/repository"
)

type SignupInput struct {
	Email    string `json:"email"`
	Password string `json:"password"`
	Name     string `json:"name"`
}

type LoginInput struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

type UserDTO struct {
	ID        string    `json:"id"`
	Email     string    `json:"email"`
	Name      string    `json:"name"`
	CreatedAt time.Time `json:"created_at"`
}

type AuthResponse struct {
	Token string  `json:"token"`
	User  UserDTO `json:"user"`
}

type AuthResolver struct {
	userRepo  *repository.UserRepository
	jwtSecret []byte
}

func NewAuthResolver(userRepo *repository.UserRepository, jwtSecret string) *AuthResolver {
	if jwtSecret == "" {
		jwtSecret = "dev-insecure-jwt-secret-change-me"
	}
	return &AuthResolver{
		userRepo:  userRepo,
		jwtSecret: []byte(jwtSecret),
	}
}

func (r *AuthResolver) Signup(ctx context.Context, input SignupInput) (*AuthResponse, *AppError) {
	email := strings.ToLower(strings.TrimSpace(input.Email))
	name := strings.TrimSpace(input.Name)
	password := input.Password

	if email == "" || !strings.Contains(email, "@") {
		return nil, &AppError{Status: http.StatusBadRequest, Code: "INVALID_EMAIL", Message: "Please enter a valid email address."}
	}
	if len(password) < 6 {
		return nil, &AppError{Status: http.StatusBadRequest, Code: "WEAK_PASSWORD", Message: "Password must be at least 6 characters."}
	}
	if name == "" {
		name = strings.Split(email, "@")[0]
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		return nil, &AppError{Status: http.StatusInternalServerError, Code: "HASH_ERROR", Message: "Failed to secure password."}
	}

	user := &repository.User{
		Email:        email,
		PasswordHash: string(hash),
		Name:         name,
	}
	if err := r.userRepo.Create(ctx, user); err != nil {
		if errors.Is(err, repository.ErrEmailAlreadyInUse) {
			return nil, &AppError{Status: http.StatusConflict, Code: "EMAIL_IN_USE", Message: "An account with this email already exists."}
		}
		if errors.Is(err, repository.ErrDBNotConfigured) {
			return nil, &AppError{Status: http.StatusServiceUnavailable, Code: "DB_UNAVAILABLE", Message: "Database is not connected."}
		}
		return nil, &AppError{Status: http.StatusInternalServerError, Code: "CREATE_USER_ERROR", Message: "Failed to create account."}
	}

	token, err := r.signToken(user.ID.Hex(), user.Email)
	if err != nil {
		return nil, &AppError{Status: http.StatusInternalServerError, Code: "TOKEN_ERROR", Message: "Failed to issue auth token."}
	}

	return &AuthResponse{
		Token: token,
		User:  toUserDTO(user),
	}, nil
}

func (r *AuthResolver) Login(ctx context.Context, input LoginInput) (*AuthResponse, *AppError) {
	email := strings.ToLower(strings.TrimSpace(input.Email))
	if email == "" || input.Password == "" {
		return nil, &AppError{Status: http.StatusBadRequest, Code: "MISSING_CREDENTIALS", Message: "Email and password are required."}
	}

	user, err := r.userRepo.FindByEmail(ctx, email)
	if err != nil {
		if errors.Is(err, repository.ErrUserNotFound) {
			return nil, &AppError{Status: http.StatusUnauthorized, Code: "INVALID_CREDENTIALS", Message: "Invalid email or password."}
		}
		if errors.Is(err, repository.ErrDBNotConfigured) {
			return nil, &AppError{Status: http.StatusServiceUnavailable, Code: "DB_UNAVAILABLE", Message: "Database is not connected."}
		}
		return nil, &AppError{Status: http.StatusInternalServerError, Code: "LOGIN_ERROR", Message: "Failed to sign in."}
	}

	if err := bcrypt.CompareHashAndPassword([]byte(user.PasswordHash), []byte(input.Password)); err != nil {
		return nil, &AppError{Status: http.StatusUnauthorized, Code: "INVALID_CREDENTIALS", Message: "Invalid email or password."}
	}

	token, err := r.signToken(user.ID.Hex(), user.Email)
	if err != nil {
		return nil, &AppError{Status: http.StatusInternalServerError, Code: "TOKEN_ERROR", Message: "Failed to issue auth token."}
	}

	return &AuthResponse{
		Token: token,
		User:  toUserDTO(user),
	}, nil
}

func (r *AuthResolver) GetMe(ctx context.Context, userID string) (*UserDTO, *AppError) {
	user, err := r.userRepo.FindByID(ctx, userID)
	if err != nil {
		if errors.Is(err, repository.ErrUserNotFound) {
			return nil, &AppError{Status: http.StatusUnauthorized, Code: "UNAUTHORIZED", Message: "User session is no longer valid."}
		}
		return nil, &AppError{Status: http.StatusInternalServerError, Code: "USER_FETCH_ERROR", Message: "Failed to load user profile."}
	}
	dto := toUserDTO(user)
	return &dto, nil
}

func (r *AuthResolver) VerifyToken(tokenStr string) (string, error) {
	tok, err := jwt.Parse(tokenStr, func(t *jwt.Token) (any, error) {
		if _, ok := t.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, errors.New("unexpected signing method")
		}
		return r.jwtSecret, nil
	})
	if err != nil || !tok.Valid {
		return "", errors.New("invalid token")
	}
	claims, ok := tok.Claims.(jwt.MapClaims)
	if !ok {
		return "", errors.New("invalid claims")
	}
	sub, ok := claims["sub"].(string)
	if !ok || sub == "" {
		return "", errors.New("missing subject")
	}
	return sub, nil
}

func (r *AuthResolver) signToken(userID, email string) (string, error) {
	now := time.Now()
	claims := jwt.MapClaims{
		"sub":   userID,
		"email": email,
		"iat":   now.Unix(),
		"exp":   now.Add(7 * 24 * time.Hour).Unix(),
	}
	tok := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return tok.SignedString(r.jwtSecret)
}

func toUserDTO(u *repository.User) UserDTO {
	return UserDTO{
		ID:        u.ID.Hex(),
		Email:     u.Email,
		Name:      u.Name,
		CreatedAt: u.CreatedAt,
	}
}
