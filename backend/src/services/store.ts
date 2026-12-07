import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { UserModel } from '../models/User';
import { ProjectModel } from '../models/Project';
import { ConversationModel } from '../models/Conversation';
import { BlueprintModel } from '../models/Blueprint';
import { ReportModel, ReportNotificationStatus, ReportStatus } from '../models/Report';
import { InvitationModel, InvitationRole, InvitationStatus } from '../models/Invitation';
import { AiGenerationModel } from '../models/AiGeneration';
import { ProjectPlanModel } from '../models/ProjectPlan';
import { hashToken, isTokenExpired, verifyTokenTimingSafe } from './tokenService';
import {
  User,
  UserOnboardingData,
  Project,
  ProjectCollaborator,
  TeamInvitation,
  Requirement,
  Technology,
  TechComparisonGroup,
  ArchitectureNode,
  ArchitectureDesignDetails,
  ArchitectureValidationReport,
  RoadmapPhase,
  ResourceItem,
  ProjectBlueprint,
  ProjectContext,
  ProjectComplexityInsight,
  ProjectReport,
  IdeaAnalysisResult,
  AiGenerationRecord,
  Message,
  Conversation
} from '../types/index';
import {
  sampleProject,
  sampleRequirements,
  sampleTechnologies,
  sampleComparisons,
  sampleArchitecture,
  sampleRoadmap,
  sampleResources,
  sampleBlueprint,
  sampleInitialMessages
} from '../data/sampleProjectData';

interface StoredUser extends User {
  passwordHash: string;
  tokenVersion: number;
  verificationTokenHash?: string | null;
  verificationTokenExpiresAt?: string | null;
  passwordResetTokenHash?: string | null;
  passwordResetExpiresAt?: string | null;
}

interface StoredInvitation extends TeamInvitation {
  tokenHash: string;
}

class InMemoryStore {
  private users: Map<string, StoredUser> = new Map();
  private projects: Map<string, Project> = new Map();
  private invitations: Map<string, StoredInvitation> = new Map();
  private reports: Map<string, ProjectReport> = new Map();
  private reportNotifyLocks: Set<string> = new Set();
  private requirements: Map<string, Requirement[]> = new Map();
  private conversations: Map<string, Message[]> = new Map();
  private technologies: Map<string, Technology[]> = new Map();
  private comparisons: Map<string, TechComparisonGroup> = new Map();
  private architectures: Map<string, ArchitectureNode[]> = new Map();
  private architectureDesigns: Map<string, ArchitectureDesignDetails> = new Map();
  private roadmaps: Map<string, RoadmapPhase[]> = new Map();
  private resources: Map<string, ResourceItem[]> = new Map();
  private blueprints: Map<string, ProjectBlueprint> = new Map();
  private analyses: Map<string, IdeaAnalysisResult> = new Map();
  private projectContexts: Map<string, ProjectContext> = new Map();
  private validationReports: Map<string, ArchitectureValidationReport> = new Map();
  private complexityInsights: Map<string, ProjectComplexityInsight> = new Map();
  private comparisonsByCategory: Map<string, Record<string, TechComparisonGroup>> = new Map();
  private planVersions: Map<string, number> = new Map();
  private planHistory: Map<string, Array<any>> = new Map();
  private aiGenerations: Map<string, AiGenerationRecord> = new Map();
  private hydratedPlans: Set<string> = new Set();

  constructor() {
    this.seedDemoData();
  }

  private toSafeUser(user: StoredUser): User {
    const {
      passwordHash: _ph,
      verificationTokenHash: _vh,
      verificationTokenExpiresAt: _ve,
      passwordResetTokenHash: _rh,
      passwordResetExpiresAt: _re,
      tokenVersion: _tv,
      ...safeUser
    } = user;
    return safeUser;
  }

  private seedDemoData() {
    // Seed default demo user: demo@stackmatch.dev / password123
    const salt = bcrypt.genSaltSync(10);
    const demoUser: StoredUser = {
      id: 'usr_demo_01',
      name: 'Alex Rivera',
      email: 'demo@stackmatch.dev',
      role: 'founder',
      emailVerified: true,
      emailVerifiedAt: new Date().toISOString(),
      emailDeliveryStatus: 'sent',
      tokenVersion: 0,
      passwordHash: bcrypt.hashSync('password123', salt),
      createdAt: new Date().toISOString()
    };
    this.users.set(demoUser.id, demoUser);
    this.users.set(demoUser.email.toLowerCase(), demoUser);

    // Seed sample showcase project (explicitly marked showcase only)
    this.projects.set(sampleProject.id, { ...sampleProject });
    this.requirements.set(sampleProject.id, [...sampleRequirements]);
    this.conversations.set(sampleProject.id, [...sampleInitialMessages]);
    this.technologies.set(sampleProject.id, [...sampleTechnologies]);
    this.comparisons.set(sampleProject.id, { ...sampleComparisons });
    this.architectures.set(sampleProject.id, [...sampleArchitecture]);
    this.roadmaps.set(sampleProject.id, [...sampleRoadmap]);
    this.resources.set(sampleProject.id, [...sampleResources]);
    this.blueprints.set(sampleProject.id, { ...sampleBlueprint });
    this.hydratedPlans.add(sampleProject.id);
  }

  // User methods
  public async createUser(name: string, email: string, passwordHash: string, username?: string): Promise<User> {
    const existing = await this.findUserByEmail(email);
    if (existing) {
      throw new Error('User with this email already exists');
    }
    const id = `usr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const user: StoredUser = {
      id,
      name,
      username: username || name.toLowerCase().replace(/\s+/g, '_'),
      email: email.toLowerCase(),
      role: 'user',
      emailVerified: false,
      emailDeliveryStatus: 'pending',
      tokenVersion: 0,
      passwordHash,
      onboardingCompleted: false,
      createdAt: new Date().toISOString()
    };
    this.users.set(id, user);
    this.users.set(email.toLowerCase(), user);

    if (mongoose.connection.readyState === 1) {
      try {
        await UserModel.create({
          name: user.name,
          username: user.username,
          email: user.email,
          passwordHash: user.passwordHash,
          role: user.role,
          emailVerified: false,
          emailDeliveryStatus: 'pending',
          tokenVersion: 0,
          onboardingCompleted: false
        });
      } catch (err: any) {
        console.warn('[Store] MongoDB user creation notice:', err.message);
      }
    }

    return this.toSafeUser(user);
  }

  public async findUserByEmail(email: string): Promise<StoredUser | null> {
    const mem = this.users.get(email.toLowerCase());
    if (mem) return mem;

    if (mongoose.connection.readyState === 1) {
      try {
        const doc = await UserModel.findOne({ email: email.toLowerCase() });
        if (doc) {
          const user: StoredUser = {
            id: (doc as any)._id?.toString() || (doc as any).id,
            name: doc.name,
            username: doc.username,
            email: doc.email,
            role: doc.role,
            emailVerified: Boolean(doc.emailVerified),
            emailVerifiedAt: doc.emailVerifiedAt ? doc.emailVerifiedAt.toISOString() : undefined,
            emailDeliveryStatus: doc.emailDeliveryStatus || 'pending',
            tokenVersion: typeof doc.tokenVersion === 'number' ? doc.tokenVersion : 0,
            verificationTokenHash: doc.verificationTokenHash || null,
            verificationTokenExpiresAt: doc.verificationTokenExpiresAt ? doc.verificationTokenExpiresAt.toISOString() : null,
            passwordResetTokenHash: doc.passwordResetTokenHash || null,
            passwordResetExpiresAt: doc.passwordResetExpiresAt ? doc.passwordResetExpiresAt.toISOString() : null,
            passwordHash: doc.passwordHash,
            onboardingCompleted: doc.onboardingCompleted,
            onboardingResponses: doc.onboardingResponses,
            createdAt: doc.createdAt?.toISOString() || new Date().toISOString()
          };
          this.users.set(user.id, user);
          this.users.set(user.email.toLowerCase(), user);
          return user;
        }
      } catch (_) {}
    }
    return null;
  }

  public async findUserById(id: string): Promise<User | null> {
    const mem = this.users.get(id);
    if (mem) {
      return this.toSafeUser(mem);
    }

    if (mongoose.connection.readyState === 1) {
      try {
        const doc = await UserModel.findById(id);
        if (doc) {
          const user: StoredUser = {
            id: doc._id.toString(),
            name: doc.name,
            username: doc.username,
            email: doc.email,
            role: doc.role,
            emailVerified: Boolean(doc.emailVerified),
            emailVerifiedAt: doc.emailVerifiedAt ? doc.emailVerifiedAt.toISOString() : undefined,
            emailDeliveryStatus: doc.emailDeliveryStatus || 'pending',
            tokenVersion: typeof doc.tokenVersion === 'number' ? doc.tokenVersion : 0,
            verificationTokenHash: doc.verificationTokenHash || null,
            verificationTokenExpiresAt: doc.verificationTokenExpiresAt ? doc.verificationTokenExpiresAt.toISOString() : null,
            passwordResetTokenHash: doc.passwordResetTokenHash || null,
            passwordResetExpiresAt: doc.passwordResetExpiresAt ? doc.passwordResetExpiresAt.toISOString() : null,
            passwordHash: doc.passwordHash,
            onboardingCompleted: doc.onboardingCompleted,
            onboardingResponses: doc.onboardingResponses,
            createdAt: doc.createdAt?.toISOString() || new Date().toISOString()
          };
          this.users.set(user.id, user);
          this.users.set(user.email.toLowerCase(), user);
          return this.toSafeUser(user);
        }
      } catch (_) {}
    }
    return null;
  }

  public getSafeUserRecord(user: StoredUser): User {
    return this.toSafeUser(user);
  }

  public async getUserTokenVersion(id: string): Promise<number | null> {
    const mem = this.users.get(id);
    if (mem) return mem.tokenVersion;

    if (mongoose.connection.readyState === 1) {
      try {
        const doc = await UserModel.findById(id).select('tokenVersion');
        if (doc) return typeof doc.tokenVersion === 'number' ? doc.tokenVersion : 0;
      } catch (_) {}
    }
    return null;
  }

  public async setEmailVerificationToken(userId: string, tokenHash: string, expiresAt: Date): Promise<void> {
    const mem = this.users.get(userId);
    if (mem) {
      mem.verificationTokenHash = tokenHash;
      mem.verificationTokenExpiresAt = expiresAt.toISOString();
      this.users.set(userId, mem);
      this.users.set(mem.email.toLowerCase(), mem);
    }

    if (mongoose.connection.readyState === 1) {
      try {
        await UserModel.findOneAndUpdate(
          { $or: [{ _id: mongoose.isValidObjectId(userId) ? userId : undefined }, { email: mem?.email }] },
          { verificationTokenHash: tokenHash, verificationTokenExpiresAt: expiresAt }
        );
      } catch (err: any) {
        console.warn('[Store] MongoDB verification token update notice:', err.message);
      }
    }
  }

  public async verifyEmailByToken(rawToken: string): Promise<{
    status: 'verified' | 'already_verified' | 'invalid' | 'expired';
    user?: User;
  }> {
    if (!rawToken || typeof rawToken !== 'string') {
      return { status: 'invalid' };
    }
    const candidateHash = hashToken(rawToken);
    let matched: StoredUser | null = null;

    for (const u of this.users.values()) {
      if (u.verificationTokenHash && verifyTokenTimingSafe(rawToken, u.verificationTokenHash)) {
        matched = u;
        break;
      }
    }

    if (!matched && mongoose.connection.readyState === 1) {
      try {
        const doc = await UserModel.findOne({ verificationTokenHash: candidateHash });
        if (doc) {
          matched = await this.findUserByEmail(doc.email);
        }
      } catch (_) {}
    }

    if (!matched) {
      return { status: 'invalid' };
    }

    if (matched.emailVerified) {
      // Prevent token replay after already verified
      matched.verificationTokenHash = null;
      matched.verificationTokenExpiresAt = null;
      return { status: 'already_verified', user: this.toSafeUser(matched) };
    }

    if (isTokenExpired(matched.verificationTokenExpiresAt)) {
      return { status: 'expired' };
    }

    const verifiedAt = new Date();
    matched.emailVerified = true;
    matched.emailVerifiedAt = verifiedAt.toISOString();
    matched.verificationTokenHash = null;
    matched.verificationTokenExpiresAt = null;
    this.users.set(matched.id, matched);
    this.users.set(matched.email.toLowerCase(), matched);

    if (mongoose.connection.readyState === 1) {
      try {
        await UserModel.findOneAndUpdate(
          { email: matched.email.toLowerCase() },
          {
            emailVerified: true,
            emailVerifiedAt: verifiedAt,
            verificationTokenHash: null,
            verificationTokenExpiresAt: null,
          }
        );
      } catch (err: any) {
        console.warn('[Store] MongoDB verifyEmail update notice:', err.message);
      }
    }

    return { status: 'verified', user: this.toSafeUser(matched) };
  }

  public async setPasswordResetToken(userId: string, tokenHash: string, expiresAt: Date): Promise<void> {
    const mem = this.users.get(userId);
    if (mem) {
      mem.passwordResetTokenHash = tokenHash;
      mem.passwordResetExpiresAt = expiresAt.toISOString();
      this.users.set(userId, mem);
      this.users.set(mem.email.toLowerCase(), mem);
    }

    if (mongoose.connection.readyState === 1) {
      try {
        await UserModel.findOneAndUpdate(
          { $or: [{ _id: mongoose.isValidObjectId(userId) ? userId : undefined }, { email: mem?.email }] },
          { passwordResetTokenHash: tokenHash, passwordResetExpiresAt: expiresAt }
        );
      } catch (err: any) {
        console.warn('[Store] MongoDB reset token update notice:', err.message);
      }
    }
  }

  public async validatePasswordResetToken(rawToken: string): Promise<{
    valid: boolean;
    reason?: 'invalid' | 'expired';
    user?: StoredUser;
  }> {
    if (!rawToken || typeof rawToken !== 'string') {
      return { valid: false, reason: 'invalid' };
    }
    const candidateHash = hashToken(rawToken);
    let matched: StoredUser | null = null;

    for (const u of this.users.values()) {
      if (u.passwordResetTokenHash && verifyTokenTimingSafe(rawToken, u.passwordResetTokenHash)) {
        matched = u;
        break;
      }
    }

    if (!matched && mongoose.connection.readyState === 1) {
      try {
        const doc = await UserModel.findOne({ passwordResetTokenHash: candidateHash });
        if (doc) {
          matched = await this.findUserByEmail(doc.email);
        }
      } catch (_) {}
    }

    if (!matched) {
      return { valid: false, reason: 'invalid' };
    }

    if (isTokenExpired(matched.passwordResetExpiresAt)) {
      return { valid: false, reason: 'expired' };
    }

    return { valid: true, user: matched };
  }

  public async consumePasswordResetTokenAndUpdatePassword(
    rawToken: string,
    newPasswordHash: string
  ): Promise<{
    status: 'reset' | 'invalid' | 'expired';
    user?: User;
  }> {
    const check = await this.validatePasswordResetToken(rawToken);
    if (!check.valid || !check.user) {
      return { status: check.reason || 'invalid' };
    }

    const target = check.user;
    target.passwordHash = newPasswordHash;
    target.passwordResetTokenHash = null;
    target.passwordResetExpiresAt = null;
    target.tokenVersion = (target.tokenVersion || 0) + 1;
    target.updatedAt = new Date().toISOString();
    this.users.set(target.id, target);
    this.users.set(target.email.toLowerCase(), target);

    if (mongoose.connection.readyState === 1) {
      try {
        await UserModel.findOneAndUpdate(
          { email: target.email.toLowerCase() },
          {
            passwordHash: newPasswordHash,
            passwordResetTokenHash: null,
            passwordResetExpiresAt: null,
            $inc: { tokenVersion: 1 },
          }
        );
      } catch (err: any) {
        console.warn('[Store] MongoDB password reset update notice:', err.message);
      }
    }

    return { status: 'reset', user: this.toSafeUser(target) };
  }

  public async updateEmailDeliveryStatus(
    userId: string,
    status: 'pending' | 'sent' | 'failed' | 'unconfigured'
  ): Promise<void> {
    const mem = this.users.get(userId);
    const now = new Date();
    if (mem) {
      mem.emailDeliveryStatus = status;
      this.users.set(userId, mem);
      this.users.set(mem.email.toLowerCase(), mem);
    }

    if (mongoose.connection.readyState === 1) {
      try {
        await UserModel.findOneAndUpdate(
          { $or: [{ _id: mongoose.isValidObjectId(userId) ? userId : undefined }, { email: mem?.email }] },
          { emailDeliveryStatus: status, lastEmailSentAt: now }
        );
      } catch (_) {}
    }
  }

  public async updateUserOnboarding(userId: string, data: UserOnboardingData): Promise<User | null> {
    const mem = this.users.get(userId);
    if (mem) {
      mem.onboardingCompleted = true;
      mem.onboardingResponses = { ...data, completedAt: new Date().toISOString() };
      this.users.set(userId, mem);
      this.users.set(mem.email.toLowerCase(), mem);
    }

    if (mongoose.connection.readyState === 1) {
      try {
        await UserModel.findOneAndUpdate(
          { $or: [{ _id: mongoose.isValidObjectId(userId) ? userId : undefined }, { email: mem?.email }] },
          { onboardingCompleted: true, onboardingResponses: { ...data, completedAt: new Date().toISOString() } }
        );
      } catch (err: any) {
        console.warn('[Store] MongoDB onboarding update notice:', err.message);
      }
    }

    return this.findUserById(userId);
  }

  // Project methods
  public async getProjects(userId?: string): Promise<Project[]> {
    const user = userId ? await this.findUserById(userId) : null;
    const userEmail = user?.email?.toLowerCase();

    if (mongoose.connection.readyState === 1) {
      try {
        const query = userId
          ? {
              $or: [
                { userId },
                ...(userEmail ? [{ 'collaborators.email': userEmail }] : []),
                { 'collaborators.userId': userId },
              ],
            }
          : {};
        const docs = await ProjectModel.find(query);
        for (const doc of docs) {
          if (!this.projects.has(doc.id)) {
            this.projects.set(doc.id, {
              id: doc.id,
              userId: doc.userId,
              name: doc.name,
              description: doc.description,
              category: doc.category,
              problemStatement: doc.problemStatement,
              status: doc.status as any,
              currentStage: doc.currentStage as any,
              summary: doc.summary as any,
              collaborators: doc.collaborators || [],
              createdAt: doc.createdAt?.toISOString() || new Date().toISOString(),
              updatedAt: doc.updatedAt?.toISOString() || new Date().toISOString()
            });
          }
        }
      } catch (_) {}
    }
    if (userId) {
      return Array.from(this.projects.values()).filter(
        (p) =>
          p.userId === userId ||
          (p.userId === 'usr_demo_01' && userId === 'usr_demo_01') ||
          Boolean(
            p.collaborators?.some(
              (c) => c.userId === userId || (userEmail && c.email.toLowerCase() === userEmail)
            )
          )
      );
    }
    return Array.from(this.projects.values());
  }

  public async getProjectById(id: string): Promise<Project | null> {
    if (this.projects.has(id)) {
      return this.projects.get(id) || null;
    }
    if (mongoose.connection.readyState === 1) {
      try {
        const doc = await ProjectModel.findOne({ id });
        if (doc) {
          const proj: Project = {
            id: doc.id,
            userId: doc.userId,
            name: doc.name,
            description: doc.description,
            category: doc.category,
            problemStatement: doc.problemStatement,
            status: doc.status as any,
            currentStage: doc.currentStage as any,
            summary: doc.summary as any,
            collaborators: doc.collaborators || [],
            createdAt: doc.createdAt?.toISOString() || new Date().toISOString(),
            updatedAt: doc.updatedAt?.toISOString() || new Date().toISOString()
          };
          this.projects.set(id, proj);
          return proj;
        }
      } catch (_) {}
    }
    return null;
  }

  public async createProject(
    userId: string,
    name: string,
    description: string = '',
    options?: {
      problemStatement?: string;
      category?: string;
      primaryUsers?: string[];
      goals?: string[];
      objectives?: string[];
      initialRequirements?: Array<{
        title: string;
        description: string;
        type?: 'functional' | 'non-functional';
        priority?: 'high' | 'medium' | 'low';
        category?: string;
      }>;
      status?: 'draft' | 'in-progress' | 'completed';
    }
  ): Promise<Project> {
    const id = `proj_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const now = new Date().toISOString();
    const primaryUsers = options?.primaryUsers && options.primaryUsers.length > 0
      ? options.primaryUsers
      : ['End Users', 'Administrators'];
    const goals = options?.goals || options?.objectives || ['Launch minimum viable product', 'Validate key user journeys'];

    const newProject: Project = {
      id,
      userId,
      name,
      description,
      category: options?.category || 'Web Application',
      problemStatement: options?.problemStatement || description,
      status: (options?.status as any) || 'draft',
      currentStage: 'idea',
      summary: {
        projectType: options?.category || 'Web & Mobile Application',
        primaryUsers,
        industry: options?.category || 'Software',
        keyFeatures: ['User Onboarding', 'Core Workflow', 'Analytics Dashboard'],
        estimatedComplexity: 'Medium',
        estimatedTimeline: '2–4 months',
        goals,
        targetAudience: primaryUsers,
        problemStatement: options?.problemStatement || description,
        category: options?.category || 'Web Application',
        objectives: goals
      },
      createdAt: now,
      updatedAt: now
    };
    this.projects.set(id, newProject);

    // Seed conversation for new project (no fake AI tech stack or roadmap injected)
    const initialMessage: Message = {
      id: `msg_${Date.now()}_1`,
      projectId: id,
      role: 'assistant',
      content: `Hi! I'm StackMatch. Tell me about "${name}". Describe your goals, target users, constraints, or preferred technologies in natural language — I'll analyze your requirements using live AI inference.`,
      timestamp: now,
      metadata: {
        stage: 'idea',
        suggestedResponses: [
          'It is a web portal for customers with role-based dashboards',
          'It is a mobile app with real-time notifications',
          'We need AI search, authentication, and payment processing'
        ]
      }
    };
    this.conversations.set(id, [initialMessage]);

    // Initial user-supplied requirements only (if provided during creation)
    if (options?.initialRequirements && options.initialRequirements.length > 0) {
      const customReqs = options.initialRequirements.map((r, idx) => ({
        id: `req_${Date.now()}_${idx + 1}`,
        projectId: id,
        title: r.title,
        description: r.description,
        type: (r.type as any) || 'functional',
        priority: (r.priority as any) || 'high',
        category: r.category || 'Core Scope',
        isMvpScope: true
      }));
      this.requirements.set(id, customReqs);
    } else {
      this.requirements.set(id, []);
    }

    this.technologies.set(id, []);
    this.architectures.set(id, []);
    this.roadmaps.set(id, []);
    this.resources.set(id, []);
    this.planVersions.set(id, 0);
    this.hydratedPlans.add(id);

    if (mongoose.connection.readyState === 1) {
      try {
        await ProjectModel.create({
          id: newProject.id,
          userId: newProject.userId,
          name: newProject.name,
          description: newProject.description,
          category: newProject.category,
          problemStatement: newProject.problemStatement,
          status: newProject.status,
          currentStage: newProject.currentStage,
          summary: newProject.summary,
        });
        await ConversationModel.create({
          projectId: id,
          userId,
          messages: [initialMessage],
        });
      } catch (err: any) {
        console.warn('[Store] MongoDB project creation notice:', err.message);
      }
    }

    return newProject;
  }

  public async updateProject(id: string, updates: Partial<Project>): Promise<Project | null> {
    const existing = this.projects.get(id);
    if (!existing) return null;

    const mergedSummary = updates.summary
      ? { ...existing.summary, ...updates.summary }
      : existing.summary;

    const updated: Project = {
      ...existing,
      ...updates,
      category: updates.category || updates.summary?.category || existing.category,
      problemStatement: updates.problemStatement || updates.summary?.problemStatement || existing.problemStatement,
      summary: mergedSummary,
      updatedAt: new Date().toISOString()
    };
    this.projects.set(id, updated);

    if (mongoose.connection.readyState === 1) {
      try {
        await ProjectModel.findOneAndUpdate(
          { id },
          {
            name: updated.name,
            description: updated.description,
            category: updated.category,
            problemStatement: updated.problemStatement,
            status: updated.status,
            currentStage: updated.currentStage,
            summary: updated.summary,
            updatedAt: new Date(),
          }
        );
      } catch (err: any) {
        console.warn('[Store] MongoDB project update notice:', err.message);
      }
    }

    return updated;
  }

  public async deleteProject(id: string): Promise<boolean> {
    if (!this.projects.has(id)) return false;
    this.projects.delete(id);
    this.requirements.delete(id);
    this.conversations.delete(id);
    this.technologies.delete(id);
    this.comparisons.delete(id);
    this.comparisonsByCategory.delete(id);
    this.architectures.delete(id);
    this.architectureDesigns.delete(id);
    this.roadmaps.delete(id);
    this.resources.delete(id);
    this.blueprints.delete(id);
    this.analyses.delete(id);
    this.projectContexts.delete(id);
    this.validationReports.delete(id);
    this.complexityInsights.delete(id);
    this.planVersions.delete(id);
    this.planHistory.delete(id);
    this.hydratedPlans.delete(id);
    for (const [repId, rep] of this.reports.entries()) {
      if (rep.projectId === id) {
        this.reports.delete(repId);
      }
    }
    for (const [genId, gen] of this.aiGenerations.entries()) {
      if (gen.projectId === id) {
        this.aiGenerations.delete(genId);
      }
    }

    if (mongoose.connection.readyState === 1) {
      try {
        await ProjectModel.findOneAndDelete({ id });
        await ConversationModel.findOneAndDelete({ projectId: id });
        await BlueprintModel.findOneAndDelete({ projectId: id });
        await ProjectPlanModel.findOneAndDelete({ projectId: id });
        await AiGenerationModel.deleteMany({ projectId: id });
        await ReportModel.deleteMany({ projectId: id });
      } catch (err: any) {
        console.warn('[Store] MongoDB project delete notice:', err.message);
      }
    }

    return true;
  }

  // Conversation & Message methods
  public async getMessages(projectId: string): Promise<Message[]> {
    const mem = this.conversations.get(projectId);
    if (mem && mem.length > 0) return mem;

    if (mongoose.connection.readyState === 1) {
      try {
        const doc = await ConversationModel.findOne({ projectId });
        if (doc && doc.messages?.length) {
          const list = doc.messages.map((m: any) => ({
            id: m.id,
            projectId,
            role: m.role,
            content: m.content,
            timestamp: m.timestamp,
            metadata: m.metadata
          }));
          this.conversations.set(projectId, list);
          return list;
        }
      } catch (_) {}
    }

    return mem || [];
  }

  public async addMessage(
    projectId: string,
    role: 'user' | 'assistant' | 'system',
    content: string,
    metadata?: any
  ): Promise<Message> {
    const list = this.conversations.get(projectId) || [];
    const newMessage: Message = {
      id: `msg_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      projectId,
      role,
      content,
      timestamp: new Date().toISOString(),
      metadata
    };
    list.push(newMessage);
    this.conversations.set(projectId, list);

    if (mongoose.connection.readyState === 1) {
      try {
        await ConversationModel.findOneAndUpdate(
          { projectId },
          { $push: { messages: newMessage } },
          { upsert: true }
        );
      } catch (err: any) {
        console.warn('[Store] MongoDB addMessage notice:', err.message);
      }
    }

    return newMessage;
  }

  // Project Plan Persistence & Hydration (MongoDB + Memory Cache)
  public async hydrateProjectPlan(projectId: string): Promise<void> {
    if (this.hydratedPlans.has(projectId)) return;
    if (mongoose.connection.readyState === 1) {
      try {
        const doc = await ProjectPlanModel.findOne({ projectId });
        if (doc) {
          if (doc.analysis) this.analyses.set(projectId, doc.analysis);
          if (Array.isArray(doc.requirements)) this.requirements.set(projectId, doc.requirements);
          if (Array.isArray(doc.technologies)) this.technologies.set(projectId, doc.technologies);
          if (doc.comparisons) this.comparisons.set(projectId, doc.comparisons);
          if (doc.comparisonsByCategory) this.comparisonsByCategory.set(projectId, doc.comparisonsByCategory);
          if (Array.isArray(doc.architecture)) this.architectures.set(projectId, doc.architecture);
          if (doc.architectureDesign) this.architectureDesigns.set(projectId, doc.architectureDesign);
          if (Array.isArray(doc.roadmap)) this.roadmaps.set(projectId, doc.roadmap);
          if (Array.isArray(doc.resources)) this.resources.set(projectId, doc.resources);
          if (doc.context) this.projectContexts.set(projectId, doc.context);
          if (doc.validationReport) this.validationReports.set(projectId, doc.validationReport);
          if (doc.complexityInsight) this.complexityInsights.set(projectId, doc.complexityInsight);
          this.planVersions.set(projectId, typeof doc.version === 'number' ? doc.version : 1);
          if (Array.isArray(doc.previousVersions)) this.planHistory.set(projectId, doc.previousVersions);
        }
      } catch (err: any) {
        console.warn('[Store] ProjectPlan hydration notice:', err.message);
      }
    }
    this.hydratedPlans.add(projectId);
  }

  public async persistProjectPlan(
    projectId: string,
    userId: string,
    options?: { archivePreviousVersion?: boolean; generationId?: string; model?: string }
  ): Promise<number> {
    await this.hydrateProjectPlan(projectId);
    const currentVersion = this.planVersions.get(projectId) || 0;
    const history = [...(this.planHistory.get(projectId) || [])];

    const existingTechs = this.technologies.get(projectId) || [];
    const existingArch = this.architectures.get(projectId) || [];
    const existingRoadmap = this.roadmaps.get(projectId) || [];

    if (options?.archivePreviousVersion && currentVersion > 0 && (existingTechs.length > 0 || existingArch.length > 0)) {
      history.unshift({
        version: currentVersion,
        savedAt: new Date().toISOString(),
        generationId: options.generationId,
        model: options.model,
        analysis: this.analyses.get(projectId),
        requirements: this.requirements.get(projectId) || [],
        technologies: existingTechs,
        architecture: existingArch,
        roadmap: existingRoadmap,
      });
      if (history.length > 10) history.length = 10;
    }

    const nextVersion = options?.archivePreviousVersion ? currentVersion + 1 : Math.max(1, currentVersion);
    this.planVersions.set(projectId, nextVersion);
    this.planHistory.set(projectId, history);

    if (mongoose.connection.readyState === 1) {
      try {
        await ProjectPlanModel.findOneAndUpdate(
          { projectId },
          {
            projectId,
            userId,
            version: nextVersion,
            analysis: this.analyses.get(projectId) || null,
            requirements: this.requirements.get(projectId) || [],
            technologies: this.technologies.get(projectId) || [],
            comparisons: this.comparisons.get(projectId) || null,
            comparisonsByCategory: this.comparisonsByCategory.get(projectId) || {},
            architecture: this.architectures.get(projectId) || [],
            architectureDesign: this.architectureDesigns.get(projectId) || null,
            roadmap: this.roadmaps.get(projectId) || [],
            resources: this.resources.get(projectId) || [],
            context: this.projectContexts.get(projectId) || null,
            validationReport: this.validationReports.get(projectId) || null,
            complexityInsight: this.complexityInsights.get(projectId) || null,
            previousVersions: history,
          },
          { upsert: true }
        );
      } catch (err: any) {
        console.warn('[Store] MongoDB persistProjectPlan notice:', err.message);
      }
    }

    return nextVersion;
  }

  public async getPlanVersion(projectId: string): Promise<{ version: number; previousVersions: any[] }> {
    await this.hydrateProjectPlan(projectId);
    return {
      version: this.planVersions.get(projectId) || 0,
      previousVersions: this.planHistory.get(projectId) || [],
    };
  }

  public async getAnalysis(projectId: string): Promise<IdeaAnalysisResult | null> {
    await this.hydrateProjectPlan(projectId);
    return this.analyses.get(projectId) || null;
  }

  public async setAnalysis(projectId: string, analysis: IdeaAnalysisResult): Promise<IdeaAnalysisResult> {
    this.analyses.set(projectId, analysis);
    return analysis;
  }

  public async getProjectContextSnapshot(projectId: string): Promise<ProjectContext | null> {
    await this.hydrateProjectPlan(projectId);
    return this.projectContexts.get(projectId) || null;
  }

  public async setProjectContextSnapshot(projectId: string, context: ProjectContext): Promise<ProjectContext> {
    this.projectContexts.set(projectId, context);
    return context;
  }

  public async getValidationReport(projectId: string): Promise<ArchitectureValidationReport | null> {
    await this.hydrateProjectPlan(projectId);
    return this.validationReports.get(projectId) || null;
  }

  public async setValidationReport(
    projectId: string,
    report: ArchitectureValidationReport
  ): Promise<ArchitectureValidationReport> {
    this.validationReports.set(projectId, report);
    return report;
  }

  public async getComplexityInsight(projectId: string): Promise<ProjectComplexityInsight | null> {
    await this.hydrateProjectPlan(projectId);
    return this.complexityInsights.get(projectId) || null;
  }

  public async setComplexityInsight(
    projectId: string,
    insight: ProjectComplexityInsight
  ): Promise<ProjectComplexityInsight> {
    this.complexityInsights.set(projectId, insight);
    return insight;
  }

  public async getArchitectureDesign(projectId: string): Promise<ArchitectureDesignDetails | null> {
    await this.hydrateProjectPlan(projectId);
    return this.architectureDesigns.get(projectId) || null;
  }

  public async setArchitectureDesign(
    projectId: string,
    design: ArchitectureDesignDetails
  ): Promise<ArchitectureDesignDetails> {
    this.architectureDesigns.set(projectId, design);
    return design;
  }

  public async getComparisonForCategory(projectId: string, category: string): Promise<TechComparisonGroup | null> {
    await this.hydrateProjectPlan(projectId);
    const map = this.comparisonsByCategory.get(projectId) || {};
    const key = category.toLowerCase().trim();
    return map[key] || null;
  }

  public async setComparisonForCategory(
    projectId: string,
    category: string,
    comp: TechComparisonGroup
  ): Promise<void> {
    const map = this.comparisonsByCategory.get(projectId) || {};
    map[category.toLowerCase().trim()] = comp;
    this.comparisonsByCategory.set(projectId, map);
  }

  // AI Generation History & Status Tracking
  public async createAiGenerationRecord(params: Omit<AiGenerationRecord, 'id' | 'createdAt'>): Promise<AiGenerationRecord> {
    const id = `aireq_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const record: AiGenerationRecord = {
      ...params,
      id,
      createdAt: new Date().toISOString(),
    };
    this.aiGenerations.set(id, record);

    if (mongoose.connection.readyState === 1) {
      try {
        await AiGenerationModel.create({
          id: record.id,
          projectId: record.projectId,
          userId: record.userId,
          operation: record.operation,
          section: record.section,
          prompt: record.prompt,
          normalizedRequirements: record.normalizedRequirements,
          model: record.model,
          provider: record.provider,
          status: record.status,
          stage: record.stage,
          version: record.version,
          previousVersionId: record.previousVersionId,
        });
      } catch (err: any) {
        console.warn('[Store] MongoDB AiGeneration create notice:', err.message);
      }
    }
    return record;
  }

  public async updateAiGenerationRecord(
    id: string,
    updates: Partial<AiGenerationRecord> & { result?: any }
  ): Promise<AiGenerationRecord | null> {
    const existing = this.aiGenerations.get(id);
    if (existing) {
      const updated: AiGenerationRecord = { ...existing, ...updates };
      this.aiGenerations.set(id, updated);
    }

    if (mongoose.connection.readyState === 1) {
      try {
        const docUpdates: Record<string, any> = { ...updates };
        if (updates.completedAt) {
          docUpdates.completedAt = new Date(updates.completedAt);
        }
        await AiGenerationModel.findOneAndUpdate({ id }, docUpdates);
      } catch (err: any) {
        console.warn('[Store] MongoDB AiGeneration update notice:', err.message);
      }
    }
    return this.aiGenerations.get(id) || null;
  }

  public async getAiGenerationById(id: string): Promise<AiGenerationRecord | null> {
    const mem = this.aiGenerations.get(id);
    if (mem) return mem;

    if (mongoose.connection.readyState === 1) {
      try {
        const doc = await AiGenerationModel.findOne({ id });
        if (doc) {
          const rec: AiGenerationRecord = {
            id: doc.id,
            projectId: doc.projectId,
            userId: doc.userId,
            operation: doc.operation,
            section: doc.section,
            prompt: doc.prompt,
            normalizedRequirements: doc.normalizedRequirements,
            model: doc.model,
            provider: doc.provider,
            status: doc.status,
            stage: doc.stage,
            usage: doc.usage,
            error: doc.error,
            errorCode: doc.errorCode,
            version: doc.version,
            previousVersionId: doc.previousVersionId,
            createdAt: doc.createdAt?.toISOString() || new Date().toISOString(),
            completedAt: doc.completedAt ? doc.completedAt.toISOString() : undefined,
          };
          this.aiGenerations.set(id, rec);
          return rec;
        }
      } catch (_) {}
    }
    return null;
  }

  public async getAiHistoryByProject(projectId: string): Promise<AiGenerationRecord[]> {
    if (mongoose.connection.readyState === 1) {
      try {
        const docs = await AiGenerationModel.find({ projectId }).sort({ createdAt: -1 }).limit(50);
        for (const doc of docs) {
          const rec: AiGenerationRecord = {
            id: doc.id,
            projectId: doc.projectId,
            userId: doc.userId,
            operation: doc.operation,
            section: doc.section,
            prompt: doc.prompt,
            normalizedRequirements: doc.normalizedRequirements,
            model: doc.model,
            provider: doc.provider,
            status: doc.status,
            stage: doc.stage,
            usage: doc.usage,
            error: doc.error,
            errorCode: doc.errorCode,
            version: doc.version,
            previousVersionId: doc.previousVersionId,
            createdAt: doc.createdAt?.toISOString() || new Date().toISOString(),
            completedAt: doc.completedAt ? doc.completedAt.toISOString() : undefined,
          };
          this.aiGenerations.set(rec.id, rec);
        }
      } catch (_) {}
    }

    return Array.from(this.aiGenerations.values())
      .filter((g) => g.projectId === projectId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  // Project Domain specifics
  public async getRequirements(projectId: string): Promise<Requirement[]> {
    await this.hydrateProjectPlan(projectId);
    return this.requirements.get(projectId) || [];
  }

  public async setRequirements(projectId: string, reqs: Requirement[]): Promise<Requirement[]> {
    this.requirements.set(projectId, reqs);
    return reqs;
  }

  public async addRequirement(projectId: string, req: Omit<Requirement, 'id' | 'projectId'>): Promise<Requirement> {
    await this.hydrateProjectPlan(projectId);
    const list = this.requirements.get(projectId) || [];
    const created: Requirement = {
      ...req,
      id: `req_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      projectId
    };
    list.push(created);
    this.requirements.set(projectId, list);
    const proj = await this.getProjectById(projectId);
    if (proj) await this.persistProjectPlan(projectId, proj.userId);
    return created;
  }

  public async updateRequirement(projectId: string, reqId: string, updates: Partial<Requirement>): Promise<Requirement | null> {
    await this.hydrateProjectPlan(projectId);
    const list = this.requirements.get(projectId) || [];
    const idx = list.findIndex((r) => r.id === reqId);
    if (idx === -1) return null;
    const updated = { ...list[idx], ...updates };
    list[idx] = updated;
    this.requirements.set(projectId, list);
    const proj = await this.getProjectById(projectId);
    if (proj) await this.persistProjectPlan(projectId, proj.userId);
    return updated;
  }

  public async deleteRequirement(projectId: string, reqId: string): Promise<boolean> {
    await this.hydrateProjectPlan(projectId);
    const list = this.requirements.get(projectId) || [];
    const filtered = list.filter((r) => r.id !== reqId);
    if (filtered.length === list.length) return false;
    this.requirements.set(projectId, filtered);
    const proj = await this.getProjectById(projectId);
    if (proj) await this.persistProjectPlan(projectId, proj.userId);
    return true;
  }

  public async getTechnologies(projectId: string): Promise<Technology[]> {
    await this.hydrateProjectPlan(projectId);
    return this.technologies.get(projectId) || [];
  }

  public async setTechnologies(projectId: string, techs: Technology[]): Promise<Technology[]> {
    this.technologies.set(projectId, techs);
    return techs;
  }

  public async getComparisons(projectId: string): Promise<TechComparisonGroup | null> {
    await this.hydrateProjectPlan(projectId);
    return this.comparisons.get(projectId) || null;
  }

  public async setComparisons(projectId: string, comp: TechComparisonGroup): Promise<TechComparisonGroup> {
    this.comparisons.set(projectId, comp);
    return comp;
  }

  public async getArchitecture(projectId: string): Promise<ArchitectureNode[]> {
    await this.hydrateProjectPlan(projectId);
    return this.architectures.get(projectId) || [];
  }

  public async setArchitecture(projectId: string, nodes: ArchitectureNode[]): Promise<ArchitectureNode[]> {
    this.architectures.set(projectId, nodes);
    return nodes;
  }

  public async getRoadmap(projectId: string): Promise<RoadmapPhase[]> {
    await this.hydrateProjectPlan(projectId);
    return this.roadmaps.get(projectId) || [];
  }

  public async setRoadmap(projectId: string, phases: RoadmapPhase[]): Promise<RoadmapPhase[]> {
    this.roadmaps.set(projectId, phases);
    return phases;
  }

  public async getResources(projectId: string): Promise<ResourceItem[]> {
    await this.hydrateProjectPlan(projectId);
    return this.resources.get(projectId) || [];
  }

  public async setResources(projectId: string, res: ResourceItem[]): Promise<ResourceItem[]> {
    this.resources.set(projectId, res);
    return res;
  }

  public async getBlueprint(
    projectId: string,
    aiMeta?: { model: string; provider: string; generationId: string; version: number }
  ): Promise<ProjectBlueprint | null> {
    const project = await this.getProjectById(projectId);
    if (!project) return null;

    await this.hydrateProjectPlan(projectId);
    const reqs = this.requirements.get(projectId) || [];
    const techs = this.technologies.get(projectId) || [];
    const arch = this.architectures.get(projectId) || [];
    const archDesign = this.architectureDesigns.get(projectId);
    const roadmap = this.roadmaps.get(projectId) || [];
    const resources = this.resources.get(projectId) || [];
    const risksInsight = this.complexityInsights.get(projectId);
    const versionNum = aiMeta?.version || this.planVersions.get(projectId) || 1;

    const checklist = [
      { id: 'chk_1', category: 'Scope & Requirements', title: 'Functional requirements scoped and prioritized', completed: reqs.length > 0 },
      { id: 'chk_2', category: 'Scope & Requirements', title: 'Target users & role-based permissions documented', completed: (project.summary?.primaryUsers?.length || 0) > 0 },
      { id: 'chk_3', category: 'Architecture', title: 'Multi-tier system topology & components defined', completed: arch.length > 0 },
      { id: 'chk_4', category: 'Architecture', title: 'Technology selections approved with suitability scores', completed: techs.length > 0 },
      { id: 'chk_5', category: 'Security', title: 'Authentication, authorization & secret protection strategy established', completed: Boolean(archDesign?.authAndAuthorization || archDesign?.securityConsiderations || projectId === sampleProject.id) },
      { id: 'chk_6', category: 'Roadmap', title: 'Phase-by-phase delivery milestones & timelines mapped', completed: roadmap.length > 0 },
      { id: 'chk_7', category: 'Quality & Testing', title: 'Acceptance criteria defined for critical user stories', completed: reqs.some(r => r.acceptanceCriteria && r.acceptanceCriteria.length > 0) },
      { id: 'chk_8', category: 'Operations', title: 'Deployment environment & container strategy specified', completed: Boolean(archDesign?.deploymentArchitecture || techs.some(t => /docker|vercel|aws|render|cloud|kubernetes/i.test(t.name))) },
      { id: 'chk_9', category: 'Risk Mitigation', title: 'Technical bottlenecks and mitigations cataloged', completed: Boolean(risksInsight?.risks?.length || projectId === sampleProject.id) },
      { id: 'chk_10', category: 'Team Readiness', title: 'Official documentation and learning guides curated', completed: resources.length > 0 }
    ];

    const dynamicSections = [
      {
        title: 'Project Overview & Executive Summary',
        description: project.description || 'Comprehensive executive brief outlining product mission and delivery window.',
        status: 'ready' as const
      },
      {
        title: 'Problem Statement & Target Users',
        description: project.problemStatement || project.summary?.problemStatement || `Targeted towards: ${(project.summary?.primaryUsers || ['End Users']).join(', ')}`,
        status: 'ready' as const
      },
      {
        title: 'Requirements & Acceptance Criteria',
        description: `${reqs.length} scoped requirements (${reqs.filter(r => r.type === 'functional').length} functional, ${reqs.filter(r => r.type === 'non-functional').length} non-functional).`,
        status: 'ready' as const
      },
      {
        title: 'Selected Technology Stack & Rationale',
        description: `${techs.length} curated technologies with suitability scores and integration guidance.`,
        status: 'ready' as const
      },
      {
        title: 'System Architecture Topography',
        description: `${arch.length} structural tiers spanning client, API, data persistence, and external services.`,
        status: 'ready' as const
      },
      {
        title: 'Sequential Development Roadmap',
        description: `${roadmap.length} delivery phases with measurable acceptance criteria and milestone prerequisites.`,
        status: 'ready' as const
      },
      {
        title: 'Technical Risks & Mitigations',
        description: 'Comprehensive bottleneck analysis with practical engineering safeguards.',
        status: 'ready' as const
      },
      {
        title: 'Official Learning Resources',
        description: `${resources.length} verified documentation links and engineering guides.`,
        status: 'ready' as const
      },
      {
        title: 'Implementation Readiness Checklist',
        description: `${checklist.filter(c => c.completed).length} of ${checklist.length} production readiness criteria verified.`,
        status: 'ready' as const
      }
    ];

    const dynamicBlueprint: ProjectBlueprint = {
      projectId,
      projectName: project.name,
      description: project.description,
      problemStatement: project.problemStatement || project.summary?.problemStatement || 'Not specified',
      category: project.category || project.summary?.category || project.summary?.industry || 'Web Application',
      objectives: project.summary?.goals || project.summary?.objectives || ['Launch minimum viable product'],
      targetAudience: project.summary?.targetAudience || project.summary?.primaryUsers || ['General Users'],
      primaryUsers: project.summary?.primaryUsers || ['End Users'],
      summary: project.summary,
      requirements: reqs,
      technologies: techs,
      architectureNodes: arch,
      architectureDesign: archDesign,
      roadmapPhases: roadmap,
      risks: risksInsight?.risks || [],
      resources,
      checklist,
      sections: dynamicSections,
      generatedDate: new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }),
      version: `${versionNum}.0.0-AI-BLUEPRINT`,
      aiMetadata: aiMeta
        ? {
            model: aiMeta.model,
            provider: aiMeta.provider,
            generationId: aiMeta.generationId,
            generatedAt: new Date().toISOString(),
            version: versionNum,
            estimateNotice: 'Timeline, complexity, and cost estimates are AI-generated planning estimates, not guaranteed delivery dates.',
          }
        : undefined,
      lastUpdated: project.updatedAt || new Date().toISOString()
    };

    if (mongoose.connection.readyState === 1) {
      try {
        await BlueprintModel.findOneAndUpdate(
          { projectId },
          { blueprint: dynamicBlueprint, userId: project.userId },
          { upsert: true }
        );
      } catch (_) {}
    }

    return dynamicBlueprint;
  }

  public async setBlueprint(projectId: string, bp: ProjectBlueprint): Promise<ProjectBlueprint> {
    this.blueprints.set(projectId, bp);
    return bp;
  }

  // Team Invitation & Collaboration methods
  private toSafeInvitation(inv: StoredInvitation): TeamInvitation {
    const { tokenHash: _th, ...safe } = inv;
    return safe;
  }

  public async createInvitation(params: {
    projectId: string;
    projectName: string;
    inviterId: string;
    inviterName: string;
    inviteeEmail: string;
    role: InvitationRole;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<{ created: boolean; reason?: 'ALREADY_COLLABORATOR' | 'INVITATION_ALREADY_PENDING'; invitation?: TeamInvitation }> {
    const normalizedEmail = params.inviteeEmail.trim().toLowerCase();
    const project = await this.getProjectById(params.projectId);
    if (
      project?.collaborators?.some((c) => c.email.toLowerCase() === normalizedEmail)
    ) {
      return { created: false, reason: 'ALREADY_COLLABORATOR' };
    }

    // Expire any stale pending invitations for this project/email first
    const existingList = await this.getInvitationsByProject(params.projectId);
    for (const inv of existingList) {
      if (inv.inviteeEmail.toLowerCase() === normalizedEmail && inv.status === 'pending') {
        if (isTokenExpired(inv.expiresAt)) {
          const memInv = this.invitations.get(inv.id);
          if (memInv) memInv.status = 'expired';
          if (mongoose.connection.readyState === 1) {
            await InvitationModel.findOneAndUpdate({ id: inv.id }, { status: 'expired' }).catch(() => {});
          }
        } else {
          return { created: false, reason: 'INVITATION_ALREADY_PENDING' };
        }
      }
    }

    const id = `inv_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const nowIso = new Date().toISOString();
    const stored: StoredInvitation = {
      id,
      projectId: params.projectId,
      projectName: params.projectName,
      inviterId: params.inviterId,
      inviterName: params.inviterName,
      inviteeEmail: normalizedEmail,
      role: params.role,
      tokenHash: params.tokenHash,
      status: 'pending',
      expiresAt: params.expiresAt.toISOString(),
      createdAt: nowIso,
    };
    this.invitations.set(id, stored);

    if (mongoose.connection.readyState === 1) {
      try {
        await InvitationModel.create({
          id: stored.id,
          projectId: stored.projectId,
          projectName: stored.projectName,
          inviterId: stored.inviterId,
          inviterName: stored.inviterName,
          inviteeEmail: stored.inviteeEmail,
          role: stored.role,
          tokenHash: stored.tokenHash,
          status: 'pending',
          expiresAt: params.expiresAt,
        });
      } catch (err: any) {
        console.warn('[Store] MongoDB invitation create notice:', err.message);
      }
    }

    return { created: true, invitation: this.toSafeInvitation(stored) };
  }

  public async getInvitationsByProject(projectId: string): Promise<TeamInvitation[]> {
    if (mongoose.connection.readyState === 1) {
      try {
        const docs = await InvitationModel.find({ projectId }).sort({ createdAt: -1 });
        for (const doc of docs) {
          if (!this.invitations.has(doc.id)) {
            this.invitations.set(doc.id, {
              id: doc.id,
              projectId: doc.projectId,
              projectName: doc.projectName,
              inviterId: doc.inviterId,
              inviterName: doc.inviterName,
              inviteeEmail: doc.inviteeEmail,
              role: doc.role,
              tokenHash: doc.tokenHash,
              status: doc.status as InvitationStatus,
              expiresAt: doc.expiresAt.toISOString(),
              respondedAt: doc.respondedAt ? doc.respondedAt.toISOString() : undefined,
              createdAt: doc.createdAt?.toISOString() || new Date().toISOString(),
            });
          }
        }
      } catch (_) {}
    }

    const items: TeamInvitation[] = [];
    for (const inv of this.invitations.values()) {
      if (inv.projectId === projectId) {
        if (inv.status === 'pending' && isTokenExpired(inv.expiresAt)) {
          inv.status = 'expired';
        }
        items.push(this.toSafeInvitation(inv));
      }
    }
    return items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  private async findStoredInvitationByRawToken(rawToken: string): Promise<StoredInvitation | null> {
    if (!rawToken) return null;
    const candidateHash = hashToken(rawToken);

    for (const inv of this.invitations.values()) {
      if (inv.tokenHash && verifyTokenTimingSafe(rawToken, inv.tokenHash)) {
        return inv;
      }
    }

    if (mongoose.connection.readyState === 1) {
      try {
        const doc = await InvitationModel.findOne({ tokenHash: candidateHash });
        if (doc) {
          const loaded: StoredInvitation = {
            id: doc.id,
            projectId: doc.projectId,
            projectName: doc.projectName,
            inviterId: doc.inviterId,
            inviterName: doc.inviterName,
            inviteeEmail: doc.inviteeEmail,
            role: doc.role,
            tokenHash: doc.tokenHash,
            status: doc.status as InvitationStatus,
            expiresAt: doc.expiresAt.toISOString(),
            respondedAt: doc.respondedAt ? doc.respondedAt.toISOString() : undefined,
            createdAt: doc.createdAt?.toISOString() || new Date().toISOString(),
          };
          this.invitations.set(loaded.id, loaded);
          return loaded;
        }
      } catch (_) {}
    }
    return null;
  }

  public async validateInvitationToken(rawToken: string): Promise<{
    valid: boolean;
    reason?: 'invalid' | 'expired' | 'already_responded' | 'revoked';
    invitation?: TeamInvitation;
  }> {
    const inv = await this.findStoredInvitationByRawToken(rawToken);
    if (!inv) {
      return { valid: false, reason: 'invalid' };
    }
    if (inv.status === 'revoked') {
      return { valid: false, reason: 'revoked' };
    }
    if (inv.status === 'accepted' || inv.status === 'rejected') {
      return { valid: false, reason: 'already_responded' };
    }
    if (inv.status === 'expired' || isTokenExpired(inv.expiresAt)) {
      inv.status = 'expired';
      return { valid: false, reason: 'expired' };
    }
    return { valid: true, invitation: this.toSafeInvitation(inv) };
  }

  public async acceptInvitation(
    rawToken: string,
    acceptingUser: User
  ): Promise<{
    status: 'accepted' | 'invalid' | 'expired' | 'revoked' | 'already_responded' | 'email_mismatch';
    invitation?: TeamInvitation;
    project?: Project | null;
  }> {
    const inv = await this.findStoredInvitationByRawToken(rawToken);
    if (!inv) return { status: 'invalid' };
    if (inv.status === 'revoked') return { status: 'revoked' };
    if (inv.status === 'accepted' || inv.status === 'rejected') return { status: 'already_responded' };
    if (inv.status === 'expired' || isTokenExpired(inv.expiresAt)) {
      inv.status = 'expired';
      return { status: 'expired' };
    }

    if (acceptingUser.email.toLowerCase() !== inv.inviteeEmail.toLowerCase()) {
      return { status: 'email_mismatch' };
    }

    const now = new Date();
    inv.status = 'accepted';
    inv.respondedAt = now.toISOString();
    inv.tokenHash = `consumed_${hashToken(inv.id + now.toISOString())}`;
    this.invitations.set(inv.id, inv);

    const project = await this.getProjectById(inv.projectId);
    if (project) {
      const collaborators: ProjectCollaborator[] = [...(project.collaborators || [])];
      if (!collaborators.some((c) => c.email.toLowerCase() === acceptingUser.email.toLowerCase())) {
        collaborators.push({
          userId: acceptingUser.id,
          email: acceptingUser.email.toLowerCase(),
          name: acceptingUser.name,
          role: inv.role,
          joinedAt: now.toISOString(),
        });
      }
      project.collaborators = collaborators;
      project.updatedAt = now.toISOString();
      this.projects.set(project.id, project);

      if (mongoose.connection.readyState === 1) {
        await ProjectModel.findOneAndUpdate(
          { id: project.id },
          { collaborators, updatedAt: now }
        ).catch(() => {});
      }
    }

    if (mongoose.connection.readyState === 1) {
      await InvitationModel.findOneAndUpdate(
        { id: inv.id },
        { status: 'accepted', respondedAt: now, tokenHash: inv.tokenHash }
      ).catch(() => {});
    }

    return { status: 'accepted', invitation: this.toSafeInvitation(inv), project };
  }

  public async rejectInvitation(
    rawToken: string
  ): Promise<{
    status: 'rejected' | 'invalid' | 'expired' | 'revoked' | 'already_responded';
    invitation?: TeamInvitation;
  }> {
    const inv = await this.findStoredInvitationByRawToken(rawToken);
    if (!inv) return { status: 'invalid' };
    if (inv.status === 'revoked') return { status: 'revoked' };
    if (inv.status === 'accepted' || inv.status === 'rejected') return { status: 'already_responded' };
    if (inv.status === 'expired' || isTokenExpired(inv.expiresAt)) {
      inv.status = 'expired';
      return { status: 'expired' };
    }

    const now = new Date();
    inv.status = 'rejected';
    inv.respondedAt = now.toISOString();
    inv.tokenHash = `consumed_${hashToken(inv.id + now.toISOString())}`;
    this.invitations.set(inv.id, inv);

    if (mongoose.connection.readyState === 1) {
      await InvitationModel.findOneAndUpdate(
        { id: inv.id },
        { status: 'rejected', respondedAt: now, tokenHash: inv.tokenHash }
      ).catch(() => {});
    }

    return { status: 'rejected', invitation: this.toSafeInvitation(inv) };
  }

  public async revokeInvitation(projectId: string, inviteId: string): Promise<boolean> {
    const inv = this.invitations.get(inviteId);
    if (inv && inv.projectId === projectId && inv.status === 'pending') {
      inv.status = 'revoked';
      inv.tokenHash = `revoked_${hashToken(inviteId + Date.now())}`;
      this.invitations.set(inviteId, inv);
    }

    if (mongoose.connection.readyState === 1) {
      const res = await InvitationModel.findOneAndUpdate(
        { id: inviteId, projectId, status: 'pending' },
        { status: 'revoked', tokenHash: `revoked_${hashToken(inviteId + Date.now())}` }
      ).catch(() => null);
      if (res) return true;
    }

    return Boolean(inv && inv.status === 'revoked');
  }

  // Persisted Report Lifecycle & Idempotent Notification Tracking
  private docToReport(doc: any): ProjectReport {
    return {
      id: doc.id,
      projectId: doc.projectId,
      userId: doc.userId,
      title: doc.title,
      status: doc.status as ReportStatus,
      completedAt: doc.completedAt ? new Date(doc.completedAt).toISOString() : undefined,
      idempotencyKey: doc.idempotencyKey || undefined,
      notificationStatus: (doc.notificationStatus || 'pending') as ReportNotificationStatus,
      notificationSentAt: doc.notificationSentAt ? new Date(doc.notificationSentAt).toISOString() : undefined,
      notificationAttempts: typeof doc.notificationAttempts === 'number' ? doc.notificationAttempts : 0,
      notificationError: doc.notificationError || undefined,
      blueprint: doc.blueprint,
      createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : new Date().toISOString(),
      updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : new Date().toISOString(),
    };
  }

  public async findReportByIdempotencyKey(
    userId: string,
    projectId: string,
    idempotencyKey?: string,
  ): Promise<ProjectReport | null> {
    const cleanIdem = idempotencyKey?.trim() || undefined;
    if (!cleanIdem) return null;

    for (const rep of this.reports.values()) {
      if (rep.userId === userId && rep.projectId === projectId && rep.idempotencyKey === cleanIdem) {
        return rep;
      }
    }

    if (mongoose.connection.readyState === 1) {
      const existingDoc = await ReportModel.findOne({
        userId,
        projectId,
        idempotencyKey: cleanIdem,
      }).catch(() => null);
      if (existingDoc) {
        const mapped = this.docToReport(existingDoc);
        this.reports.set(mapped.id, mapped);
        return mapped;
      }
    }

    return null;
  }

  public async createAndPersistReport(params: {
    projectId: string;
    userId: string;
    title: string;
    blueprint: ProjectBlueprint;
    idempotencyKey?: string;
  }): Promise<{ report: ProjectReport; deduplicated: boolean }> {
    const cleanIdem = params.idempotencyKey?.trim() || undefined;

    if (cleanIdem) {
      const existing = await this.findReportByIdempotencyKey(params.userId, params.projectId, cleanIdem);
      if (existing) {
        return { report: existing, deduplicated: true };
      }
    }

    const now = new Date();
    const id = `rep_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const newReport: ProjectReport = {
      id,
      projectId: params.projectId,
      userId: params.userId,
      title: params.title,
      status: 'completed',
      completedAt: now.toISOString(),
      idempotencyKey: cleanIdem,
      notificationStatus: 'pending',
      notificationAttempts: 0,
      blueprint: params.blueprint,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    this.reports.set(id, newReport);

    if (mongoose.connection.readyState === 1) {
      try {
        await ReportModel.create({
          id: newReport.id,
          projectId: newReport.projectId,
          userId: newReport.userId,
          title: newReport.title,
          status: 'completed',
          completedAt: now,
          idempotencyKey: cleanIdem || null,
          notificationStatus: 'pending',
          notificationAttempts: 0,
          blueprint: params.blueprint,
        });
        await BlueprintModel.findOneAndUpdate(
          { projectId: params.projectId },
          { blueprint: params.blueprint, userId: params.userId },
          { upsert: true }
        );
      } catch (err: any) {
        // Handle duplicate idempotency race safely on concurrent calls
        if (cleanIdem && err?.code === 11000) {
          const raced = await ReportModel.findOne({
            userId: params.userId,
            projectId: params.projectId,
            idempotencyKey: cleanIdem,
          }).catch(() => null);
          if (raced) {
            const mapped = this.docToReport(raced);
            this.reports.set(mapped.id, mapped);
            return { report: mapped, deduplicated: true };
          }
        }
        throw err;
      }
    }

    // Confirm report can be retrieved before confirming readiness for email dispatch
    const verified = await this.getReportById(id);
    if (!verified || verified.status !== 'completed') {
      throw new Error('Report persistence verification failed.');
    }

    return { report: verified, deduplicated: false };
  }

  public async getReportById(reportId: string): Promise<ProjectReport | null> {
    if (this.reports.has(reportId)) {
      return this.reports.get(reportId) || null;
    }

    if (mongoose.connection.readyState === 1) {
      try {
        const doc = await ReportModel.findOne({ id: reportId });
        if (doc) {
          const mapped = this.docToReport(doc);
          this.reports.set(reportId, mapped);
          return mapped;
        }
      } catch (_) {}
    }

    return null;
  }

  public async getReportsByProject(projectId: string): Promise<ProjectReport[]> {
    if (mongoose.connection.readyState === 1) {
      try {
        const docs = await ReportModel.find({ projectId }).sort({ createdAt: -1 });
        for (const doc of docs) {
          const mapped = this.docToReport(doc);
          this.reports.set(mapped.id, mapped);
        }
      } catch (_) {}
    }

    return Array.from(this.reports.values())
      .filter((r) => r.projectId === projectId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  public async getReportsByUser(userId: string): Promise<ProjectReport[]> {
    const userProjects = await this.getProjects(userId);
    const allowedProjectIds = new Set(userProjects.map((p) => p.id));

    if (mongoose.connection.readyState === 1) {
      try {
        const docs = await ReportModel.find({
          $or: [
            { userId },
            ...(allowedProjectIds.size > 0 ? [{ projectId: { $in: Array.from(allowedProjectIds) } }] : []),
          ],
        }).sort({ createdAt: -1 });
        for (const doc of docs) {
          const mapped = this.docToReport(doc);
          this.reports.set(mapped.id, mapped);
        }
      } catch (_) {}
    }

    return Array.from(this.reports.values())
      .filter((r) => r.userId === userId || allowedProjectIds.has(r.projectId))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  /**
   * Atomically claims notification lock for a report if it has not already been notified.
   */
  public claimReportNotificationLock(reportId: string): boolean {
    const rep = this.reports.get(reportId);
    if (!rep || rep.notificationStatus === 'sent' || this.reportNotifyLocks.has(reportId)) {
      return false;
    }
    this.reportNotifyLocks.add(reportId);
    return true;
  }

  public releaseReportNotificationLock(reportId: string): void {
    this.reportNotifyLocks.delete(reportId);
  }

  public async updateReportNotificationStatus(
    reportId: string,
    status: ReportNotificationStatus,
    errorMessage?: string | null
  ): Promise<ProjectReport | null> {
    const rep = await this.getReportById(reportId);
    if (!rep) return null;

    const now = new Date();
    rep.notificationStatus = status;
    rep.notificationAttempts = (rep.notificationAttempts || 0) + 1;
    rep.notificationSentAt = status === 'sent' ? now.toISOString() : rep.notificationSentAt;
    rep.notificationError = status === 'sent' ? undefined : errorMessage || 'Email delivery failed';
    rep.updatedAt = now.toISOString();
    this.reports.set(reportId, rep);

    if (mongoose.connection.readyState === 1) {
      try {
        await ReportModel.findOneAndUpdate(
          { id: reportId },
          {
            notificationStatus: status,
            $inc: { notificationAttempts: 1 },
            ...(status === 'sent' ? { notificationSentAt: now, notificationError: null } : { notificationError: errorMessage || 'Email delivery failed' }),
          }
        );
      } catch (_) {}
    }

    return rep;
  }
}

export const store = new InMemoryStore();
