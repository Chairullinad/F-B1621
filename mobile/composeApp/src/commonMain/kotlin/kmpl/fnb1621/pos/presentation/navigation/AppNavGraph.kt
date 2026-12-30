package kmpl.fnb1621.pos.presentation.navigation

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.navigation.NavHostController
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import kmpl.fnb1621.pos.core.designsystem.FnbColors
import kmpl.fnb1621.pos.core.network.ApiResult
import kmpl.fnb1621.pos.domain.model.OpnamePhase
import kmpl.fnb1621.pos.domain.usecase.LogoutUseCase
import kmpl.fnb1621.pos.domain.usecase.RestoreSessionUseCase
import kmpl.fnb1621.pos.domain.usecase.SwitchOutletUseCase
import kmpl.fnb1621.pos.domain.usecase.SyncSessionUseCase
import kmpl.fnb1621.pos.presentation.attendance.AttendanceScreen
import kmpl.fnb1621.pos.presentation.attendance.AttendanceViewModel
import kmpl.fnb1621.pos.presentation.closing.ClosingScreen
import kmpl.fnb1621.pos.presentation.closing.ClosingViewModel
import kmpl.fnb1621.pos.presentation.dashboard.DashboardScreen
import kmpl.fnb1621.pos.presentation.dashboard.DashboardViewModel
import kmpl.fnb1621.pos.presentation.handover.HandoverScreen
import kmpl.fnb1621.pos.presentation.handover.HandoverViewModel
import kmpl.fnb1621.pos.presentation.login.LoginScreen
import kmpl.fnb1621.pos.presentation.login.LoginViewModel
import kmpl.fnb1621.pos.presentation.opname.OpnameScreen
import kmpl.fnb1621.pos.presentation.opname.OpnameViewModel
import kmpl.fnb1621.pos.presentation.pos.PosScreen
import kmpl.fnb1621.pos.presentation.pos.PosViewModel
import kmpl.fnb1621.pos.presentation.printer.PrinterViewModel
import kmpl.fnb1621.pos.presentation.shell.CashierMainShell
import kmpl.fnb1621.pos.presentation.waste.WasteScreen
import kmpl.fnb1621.pos.presentation.waste.WasteViewModel
import kmpl.fnb1621.pos.resources.Res
import kmpl.fnb1621.pos.resources.logo_1621_group_stacked
import org.jetbrains.compose.resources.painterResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel

object FnbRoutes {
    const val SPLASH = "splash"
    const val LOGIN = "login"
    const val CASHIER_SHELL = "cashier_shell"
    const val DASHBOARD = "dashboard"
    const val POS = "pos"
    const val HANDOVER = "handover"
    const val OPNAME_ARG_PHASE = "phase"
    const val OPNAME = "opname/{$OPNAME_ARG_PHASE}"
    const val WASTE = "waste"
    const val CLOSING = "closing"
    const val ATTENDANCE = "attendance"

    fun opname(phase: OpnamePhase): String = "opname/${phase.apiValue}"
}

@Composable
fun AppNavGraph(
    navController: NavHostController = rememberNavController(),
    printerViewModel: PrinterViewModel = koinViewModel(),
) {
    NavHost(
        navController = navController,
        startDestination = FnbRoutes.SPLASH,
    ) {
        composable(FnbRoutes.SPLASH) {
            val restoreSession: RestoreSessionUseCase = koinInject()
            val syncSession: SyncSessionUseCase = koinInject()
            val logout: LogoutUseCase = koinInject()

            LaunchedEffect(Unit) {
                val saved = restoreSession()
                if (saved == null) {
                    navController.navigate(FnbRoutes.LOGIN) {
                        popUpTo(FnbRoutes.SPLASH) { inclusive = true }
                    }
                    return@LaunchedEffect
                }
                val target = when (val synced = syncSession()) {
                    is ApiResult.Success -> FnbRoutes.CASHIER_SHELL
                    is ApiResult.Error -> {
                        if (synced.statusCode == 401) {
                            logout()
                            FnbRoutes.LOGIN
                        } else {
                            FnbRoutes.CASHIER_SHELL
                        }
                    }
                }
                navController.navigate(target) {
                    popUpTo(FnbRoutes.SPLASH) { inclusive = true }
                }
            }

            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(FnbColors.PageBackground),
                contentAlignment = Alignment.Center,
            ) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(16.dp),
                    modifier = Modifier.padding(24.dp),
                ) {
                    Image(
                        painter = painterResource(Res.drawable.logo_1621_group_stacked),
                        contentDescription = "1621 Group",
                        contentScale = ContentScale.Fit,
                        modifier = Modifier.size(120.dp),
                    )
                    CircularProgressIndicator(
                        color = FnbColors.PrimaryBlue,
                        modifier = Modifier.size(28.dp),
                        strokeWidth = 3.dp,
                    )
                    Text(
                        text = "Memuat sesi aplikasi...",
                        fontSize = 13.sp,
                        color = FnbColors.TextSecondary,
                    )
                }
            }
        }

        composable(FnbRoutes.LOGIN) {
            val vm: LoginViewModel = koinViewModel()
            LoginScreen(
                viewModel = vm,
                onLoginSuccess = {
                    navController.navigate(FnbRoutes.CASHIER_SHELL) {
                        popUpTo(FnbRoutes.LOGIN) { inclusive = true }
                    }
                },
            )
        }

        composable(FnbRoutes.CASHIER_SHELL) {
            val restoreSession: RestoreSessionUseCase = koinInject()
            val switchOutlet: SwitchOutletUseCase = koinInject()
            val logout: LogoutUseCase = koinInject()

            CashierMainShell(
                printerViewModel = printerViewModel,
                restoreSessionUseCase = restoreSession,
                switchOutletUseCase = switchOutlet,
                logoutUseCase = logout,
                onLoggedOut = {
                    navController.navigate(FnbRoutes.LOGIN) {
                        popUpTo(FnbRoutes.CASHIER_SHELL) { inclusive = true }
                    }
                },
            )
        }

        composable(FnbRoutes.DASHBOARD) {
            val vm: DashboardViewModel = koinViewModel()
            DashboardScreen(
                viewModel = vm,
                printerViewModel = printerViewModel,
                onOpenOrders = { navController.navigate(FnbRoutes.CASHIER_SHELL) },
                onOpenPos = { navController.navigate(FnbRoutes.POS) },
                onOpenClosing = { navController.navigate(FnbRoutes.CLOSING) },
                onOpenStockMenu = { navController.navigate(FnbRoutes.CASHIER_SHELL) },
                onOpenOpname = { navController.navigate(FnbRoutes.opname(OpnamePhase.GENERAL)) },
                onOpenAttendance = { navController.navigate(FnbRoutes.ATTENDANCE) },
                onLoggedOut = {
                    navController.navigate(FnbRoutes.LOGIN) {
                        popUpTo(0) { inclusive = true }
                    }
                },
            )
        }

        composable(FnbRoutes.POS) {
            val vm: PosViewModel = koinViewModel()
            PosScreen(
                viewModel = vm,
                printerViewModel = printerViewModel,
                onBack = { navController.popBackStack() },
            )
        }

        composable(FnbRoutes.HANDOVER) {
            val vm: HandoverViewModel = koinViewModel()
            HandoverScreen(
                viewModel = vm,
                onBack = { navController.popBackStack() },
                onGoToClosing = {
                    navController.navigate(FnbRoutes.CLOSING) {
                        popUpTo(FnbRoutes.HANDOVER) { inclusive = false }
                    }
                },
            )
        }

        composable(
            route = FnbRoutes.OPNAME,
            arguments = listOf(
                navArgument(FnbRoutes.OPNAME_ARG_PHASE) {
                    type = NavType.StringType
                    defaultValue = OpnamePhase.GENERAL.apiValue
                },
            ),
        ) { backStackEntry ->
            val rawPhase = backStackEntry.arguments?.getString(FnbRoutes.OPNAME_ARG_PHASE)
            val initialPhase = OpnamePhase.fromApi(rawPhase)
            val vm: OpnameViewModel = koinViewModel()
            OpnameScreen(
                initialPhase = initialPhase,
                viewModel = vm,
                onBack = { navController.popBackStack() },
            )
        }

        composable(FnbRoutes.WASTE) {
            val vm: WasteViewModel = koinViewModel()
            WasteScreen(
                viewModel = vm,
                onBack = { navController.popBackStack() },
            )
        }

        composable(FnbRoutes.CLOSING) {
            val vm: ClosingViewModel = koinViewModel()
            ClosingScreen(
                viewModel = vm,
                printerViewModel = printerViewModel,
                onBack = { navController.popBackStack() },
            )
        }

        composable(FnbRoutes.ATTENDANCE) {
            val vm: AttendanceViewModel = koinViewModel()
            AttendanceScreen(
                viewModel = vm,
                onBack = { navController.popBackStack() },
            )
        }
    }
}
