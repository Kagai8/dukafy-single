<?php

namespace App\Models;

use App\Models\Concerns\LogsActivity;
use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\DatabaseNotification;
use Illuminate\Notifications\DatabaseNotificationCollection; // 🟢 NEW: Import Spatie Trait
use Illuminate\Notifications\Notifiable;
use Illuminate\Support\Carbon;
use Laravel\Fortify\TwoFactorAuthenticatable;
use Laravel\Sanctum\HasApiTokens;
use Spatie\Permission\Traits\HasRoles;

/**
 * App\Models\User
 *
 * QA-GENERATED: generated from the live schema. Re-run the generator after a migration.
 *
 * @property int $id
 * @property string $name
 * @property string $email
 * @property Carbon|null $email_verified_at
 * @property bool $is_active
 * @property string $password
 * @property string|null $remember_token
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 * @property string|null $two_factor_secret
 * @property string|null $two_factor_recovery_codes
 * @property Carbon|null $two_factor_confirmed_at
 * @property-read Role|null $role
 * @property-read bool $is_global_user
 * @property-read DatabaseNotificationCollection<int, DatabaseNotification> $unreadNotifications
 *
 * @method static \Illuminate\Database\Eloquent\Builder<static> newModelQuery()
 * @method static \Illuminate\Database\Eloquent\Builder<static> newQuery()
 * @method static \Illuminate\Database\Eloquent\Builder<static> query()
 * @method static \Illuminate\Database\Eloquent\Collection<int, \App\Models\User> all(mixed $columns = ['*'])
 * @method static int count(string $columns = '*')
 * @method static \App\Models\User create(array $attributes = [])
 * @method static \Illuminate\Database\Eloquent\Factories\Factory factory(mixed $count = null, array $state = [])
 * @method static \App\Models\User find(mixed $id, array|string $columns = ['*'])
 * @method static \App\Models\User firstOrCreate(array $attributes = [], array $values = [])
 * @method static \Illuminate\Database\Eloquent\Builder<static> where(\Closure|string|array $column, mixed $operator = null, mixed $value = null, string $boolean = 'and')
 * @method static \Illuminate\Database\Eloquent\Builder<static> whereHas(string $relation, ?\Closure $callback = null, string $operator = '>=', int|string $count = 1)
 * @method static \Illuminate\Database\Eloquent\Builder<static> whereIn(string $column, mixed $values, string $boolean = 'and', bool $not = false)
 * @method static \Illuminate\Database\Eloquent\Builder<static> with(mixed $relations, mixed $callback = null)
 * @method bool|null delete()
 * @method int increment(string $column, mixed $amount = 1, array $extra = [])
 * @method int decrement(string $column, mixed $amount = 1, array $extra = [])
 */
class User extends Authenticatable
{
    /** @use HasFactory<UserFactory> */
    // 🟢 NEW: Add HasRoles trait
    use HasApiTokens, HasFactory, HasRoles, LogsActivity, Notifiable, TwoFactorAuthenticatable;

    /**
     * @return list<string>
     */
    public function activityExcluded(): array
    {
        return ['password', 'remember_token', 'two_factor_secret', 'two_factor_recovery_codes'];
    }

    /**
     * New instances match the schema default so code that inspects a freshly
     * created user (auth middleware, factories) never reads a null flag.
     *
     * @var array<string, mixed>
     */
    protected $attributes = [
        'is_active' => true,
    ];

    /**
     * The attributes that are mass assignable.
     *
     * @var list<string>
     */
    protected $fillable = [
        'name',
        'email',
        'password',
        'role_id',
        'warehouse_console',
    ];

    /**
     * The attributes that should be hidden for serialization.
     *
     * @var list<string>
     */
    protected $hidden = [
        'password',
        'remember_token',
        'two_factor_secret',
        'two_factor_recovery_codes',
    ];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'warehouse_console' => 'boolean',
        ];
    }

    // --- Relationships ---

    /**
     * @return BelongsTo<Role, $this>
     */
    /**
     * Get the Role associated with the User.
     */
    public function role(): BelongsTo
    {
        // Keep this relationship for your existing system,
        // even though Spatie handles role assignment internally.
        return $this->belongsTo(Role::class);
    }

    // --- Scoping Logic (Global Access) ---

    /**
     * Determine if the user has full, unrestricted access to the store.
     * Granted to Super Admins and to any role flagged with full store access.
     */
    public function isGlobal(): bool
    {
        // 1. Robust: Check for specific Super Admin role name (Spatie)
        if ($this->hasRole('super-administrator')) {
            return true;
        }

        // 2. Flexible: Check if ANY assigned role carries full store access.
        return $this->roles->contains(function ($role) {
            return (bool) $role->getAttribute('full_store_access');
        });
    }

    /**
     * Backend mirror of the `is_global_user` prop shared with the frontend.
     */
    protected function isGlobalUser(): Attribute
    {
        return Attribute::get(fn (): bool => $this->isGlobal());
    }
}
